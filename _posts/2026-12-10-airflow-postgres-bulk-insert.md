---
layout: post
title: "Airflow 에서 PostgreSQL 대량 insert: 네 가지 방식 비교"
categories: data_engineering
tags: Airflow PostgreSQL COPY execute_values 성능
description: 한 건씩, insert_rows, execute_values, COPY 를 건수를 늘려가며 잰 결과
---
데이터 파이프라인에서 PostgreSQL 에 대량으로 적재할 일이 많았는데, insert 속도 때문에 전체 처리 시간이 늘어지곤 했습니다. 어떤 방식이 나은지 직접 재 봤습니다.

## 방법
pandas DataFrame 으로 타입 등을 전처리한 뒤 PostgreSQL 에 넣었습니다. 매번 테이블을 `TRUNCATE` 하고, 건수를 점점 늘려가며 쟀습니다.

- **한 건씩**: DataFrame 을 한 행씩 insert
- **insert_rows**: Airflow Hook 의 `insert_rows`. `commit_every` 를 1만, 3만, 5만으로 바꿔 비교
- **execute_values**
- **COPY**: `copy_expert`

## 결과

| 건수 | 한 건씩 | insert_rows (1만) | insert_rows (3만) | insert_rows (5만) | COPY | execute_values |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 0.64초 | 0.41초 | 0.37초 | 0.19초 | 0.12초 | 0.13초 |
| 1,000 | 2.57초 | 1.53초 | 1.93초 | 3.06초 | 0.16초 | 0.83초 |
| 1만 | 51.38초 | 21.18초 | 28.57초 | 25.54초 | 0.61초 | 2.88초 |
| 10만 | 3분 24초 | 3분 9초 | 3분 19초 | 3분 14초 | 4.55초 | 20.26초 |
| 30만 | 제외 | 제외 | 제외 | 제외 | 16.69초 | 1분 5초 |
| 50만 | 제외 | 제외 | 제외 | 제외 | 31.53초 | 1분 25초 |
| 100만 | 제외 | 제외 | 제외 | 제외 | 1분 1초 | 2분 24초 |
| 500만 | 제외 | 제외 | 제외 | 제외 | 2분 24초 | 15분 47초 |

"제외"는 너무 오래 걸려서 재지 않은 것입니다.

## 정리
- **COPY 가 가장 빨랐고**, 건수가 많아질수록 차이가 커졌습니다.
- `insert_rows` 는 **커밋 주기를 바꿔도 크게 달라지지 않았습니다.**
- 한 건씩 넣는 방식은 호출이 반복되면서 파이썬과 DB 사이의 부담이 쌓여, 대량 적재에는 맞지 않았습니다.

## 덧붙임: insert_rows 가 빠르지 않았던 이유
나중에 확인해 보니 `insert_rows` 는 내부에서 `executemany` 를 쓰더라도 크게 빨라지기 어렵습니다. [psycopg2 문서](https://www.psycopg.org/docs/cursor.html)에 `executemany` 는 `execute` 를 반복 호출하는 것보다 빠르지 않다고 되어 있습니다. 10만 건에서 한 건씩 넣은 것과 시간이 비슷했던 것도 이 때문으로 보입니다.

최신 버전의 [PostgresHook](https://github.com/apache/airflow/blob/main/providers/postgres/src/airflow/providers/postgres/hooks/postgres.py)은 psycopg2 를 쓸 때 `fast_executemany=True` 를 주면 `execute_values` 로 넣습니다. 버전에 따라 다를 수 있으니 쓰는 버전의 코드를 확인해 보는 게 좋습니다.
