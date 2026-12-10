---
layout: post
title: "Airflow 를 써보니 제일 헷갈렸던 것: 실행 날짜와 catchup"
categories: data_engineering
tags: Airflow 스케줄 catchup data_interval
description: Airflow 2.11 의 data_interval, logical_date, catchup 동작 정리
---
Airflow 를 써보니 제일 헷갈렸던 것은 날짜였습니다. 오늘 실행됐는데 DAG 안의 날짜는 어제로 찍혀 있었습니다. 그때 헷갈렸던 점을 기록해 둡니다. Airflow 2.11 기준입니다.

## 실행은 구간이 끝난 뒤에
Airflow 는 스케줄을 시점이 아니라 **구간**으로 봅니다. 구간의 데이터가 다 쌓여야 처리할 수 있으니, 실행은 구간이 끝난 뒤에 됩니다.

매일 05시에 도는 DAG(`0 5 * * *`)가 2025-03-02 05:00 에 실행됐다면 값은 이렇습니다(UTC 기준).

| 값 | 날짜 | 의미 |
|---|---|---|
| `data_interval_start` | 2025-03-01 05:00 | 구간의 시작 |
| `data_interval_end` | 2025-03-02 05:00 | 구간의 끝 |
| `logical_date` | 2025-03-01 05:00 | 구간의 시작과 같음 |
| `ds` | 2025-03-01 | `logical_date` 의 날짜 |
| 실제 실행 | 2025-03-02 05:00 이후 | 구간이 끝난 뒤 |

위 표는 기본 설정일 때의 값입니다. `[scheduler] create_cron_data_intervals` 를 `False` 로 바꾸면 cron 스케줄이 구간 없이 실행 시점 하나로 만들어져서 값이 달라집니다. 기본값은 `True` 입니다.

`execution_date` 는 `logical_date` 의 옛 이름입니다. 이름 때문에 "실행한 날짜"로 읽기 쉬운데, 실제로는 처리할 구간의 시작입니다. 2.11 에서는 deprecated 이고 Airflow 3 에서는 없어지므로 새로 쓸 때는 `logical_date` 나 `data_interval_start` 를 쓰는 게 좋습니다. `next_ds`, `prev_ds`, `yesterday_ds`, `tomorrow_ds` 도 deprecated 입니다.

## 구간으로 조회하기
추출 범위는 구간의 시작과 끝을 그대로 쓰면 됩니다.

{% raw %}
```sql
SELECT *
FROM logs
WHERE created_at >= '{{ data_interval_start }}'
  AND created_at <  '{{ data_interval_end }}'
```
{% endraw %}

여기서 주의할 점은 구간이 **05시부터 05시까지**라는 것입니다. 전날 00시부터 24시까지가 필요하다면 하루의 경계를 직접 맞춰야 합니다.

{% raw %}
```sql
WHERE created_at >= '{{ data_interval_end.in_timezone("Asia/Seoul").start_of("day").subtract(days=1) }}'
  AND created_at <  '{{ data_interval_end.in_timezone("Asia/Seoul").start_of("day") }}'
```
{% endraw %}

## 한국 시간을 쓸 때
DAG 의 타임존을 `Asia/Seoul` 로 잡아도 템플릿의 날짜 값은 UTC 입니다. 한국 시간 3월 1일 05:00 은 UTC 로 2월 28일 20:00 이라서, `ds` 가 `2025-02-28` 이 됩니다. 한국 날짜가 필요하면 변환해서 씁니다.

{% raw %}
```
{{ data_interval_start.in_timezone("Asia/Seoul") | ds }}
```
{% endraw %}

## catchup=False
`catchup` 은 `start_date` 부터 지금까지 밀린 구간을 어떻게 할지 정합니다.

- `True`: 끝난 구간을 전부 실행합니다. 2.11 의 기본값입니다.
- `False`: 끝난 구간 중 **가장 최근 것 하나만** 실행합니다.

`False` 라고 해서 "켜도 아무것도 안 돈다"는 뜻은 아닙니다.

## 13일과 28일에 도는 스케줄
`0 5 13,28 * *` 처럼 한 달에 두 번 도는 스케줄은 더 헷갈립니다. 구간이 13일에서 28일, 28일에서 다음 달 13일로 나뉩니다.

`start_date` 가 2025-03-01, `catchup=False` 인 DAG 를 4월 11일에 켰다고 해 보겠습니다.

| 구간 | 4월 11일 시점 |
|---|---|
| 3월 13일 ~ 3월 28일 | 끝남. **켜자마자 이 구간이 실행됨** |
| 3월 28일 ~ 4월 13일 | 아직 안 끝남. 4월 13일 05:00 에 실행 |

4월 11일에 켰는데 `ds` 는 `2025-03-13` 인 실행이 생깁니다. 처음 보면 오래된 날짜가 돈 것 같지만, 끝난 구간 중에서는 가장 최근 것입니다.

## 정리
- 날짜는 실행 시점이 아니라 **처리할 구간**을 가리킵니다.
- 조회 조건은 `data_interval_start` 이상, `data_interval_end` 미만으로 씁니다.
- 한국 날짜가 필요하면 `in_timezone` 으로 바꿉니다.
- `catchup=False` 여도 DAG 를 켜면 한 번은 돌 수 있으니, 적재 로직이 있다면 켜기 전에 어떤 구간이 돌지 확인합니다.

참고: [Airflow 2.11 DAG Runs](https://airflow.apache.org/docs/apache-airflow/2.11.0/core-concepts/dag-run.html), [Templates reference](https://airflow.apache.org/docs/apache-airflow/2.11.0/templates-ref.html), [Time Zones](https://airflow.apache.org/docs/apache-airflow/2.11.0/authoring-and-scheduling/timezone.html)
