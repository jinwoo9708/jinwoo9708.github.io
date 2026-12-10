---
layout: post
title: "프로젝트 회고: Athena 에서 UPDATE 가 안 돼서 Iceberg 를 조사했다"
categories: data_engineering
tags: Iceberg DeltaLake Athena S3 ECS
description: Delta Lake 관리 테이블을 prd 에서 고치기 어려웠던 일을 돌아보며 Iceberg 를 조사한 기록
---
프로젝트를 마치고 회고하면서 아쉬웠던 점이 있어 Iceberg 테이블을 조사했습니다.

그 프로젝트에서는 크롤링한 파일을 S3 에 쌓고, 어떤 파일을 처리했는지 **관리하는 테이블**을 두었습니다. 파일의 경로와 상태를 담은 테이블이라 UPDATE 가 필요했습니다.

## Delta Lake 를 고른 이유
처리 코드는 Spark 없이 ECS Fargate 의 파이썬에서 돌았습니다. Delta Lake 는 `deltalake`(delta-rs) 패키지로 Spark 없이 MERGE 를 할 수 있었고, 써 본 경험도 있었습니다.

```python
from deltalake import DeltaTable

(
    DeltaTable(table_uri)
    .merge(source=df, predicate="target.id = source.id",
           source_alias="source", target_alias="target")
    .when_matched_update_all()
    .when_not_matched_insert_all()
    .execute()
)
```

## 문제는 운영에서
문제가 생겨 값 몇 개를 직접 고쳐야 할 때였습니다. 운영(prd) 환경에서는 코드로 업데이트하는 데 한계가 있었습니다. 로컬에서 직접 고치기 어려웠고, Lambda 나 Glue 도 쓸 수 없는 상황이었습니다.

그러면 남는 방법은 Athena 에서 SQL 로 고치는 것인데, **Athena 는 Delta Lake 테이블을 읽기만 합니다.** `UPDATE`, `INSERT`, `DELETE` 를 지원하지 않습니다([AWS 문서](https://docs.aws.amazon.com/athena/latest/ug/delta-lake-tables.html)). 간단한 보정도 우회하거나 다시 적재해야 했습니다.

## Iceberg 는 Athena 에서 UPDATE 가 된다
Iceberg 테이블이라면 Athena 에서 바로 고칠 수 있습니다.

```sql
CREATE TABLE file_status (id int, s3_path string, status string)
LOCATION 's3://my-bucket/file_status/'
TBLPROPERTIES ('table_type' = 'ICEBERG');

UPDATE file_status SET status = 'DONE' WHERE id = 1;
```

`MERGE INTO` 와 `DELETE` 도 지원합니다.

## 비교

| 구분 | Delta Lake | Iceberg |
|---|---|---|
| 중심 | Spark | 엔진 중립 |
| 메타데이터 | `_delta_log` | 스냅샷과 매니페스트 |
| Athena UPDATE | 불가 | 가능 |

Iceberg 는 파티션 방식도 재적재 없이 바꿀 수 있습니다(Partition Evolution). 다만 기능 자체는 크게 다르다고 느끼지 않았습니다. 차이는 **Athena 에서 DML 이 되는가**였습니다.

## 쓰게 된다면 챙길 것
Athena 의 `UPDATE` 는 기존 파일을 다시 쓰지 않고 삭제 정보를 따로 남기는 방식(merge-on-read)입니다. 수정이 잦으면 작은 파일이 쌓이므로 정리가 필요합니다.

```sql
OPTIMIZE file_status REWRITE DATA USING BIN_PACK;  -- 작은 파일 합치기
VACUUM file_status;                                -- 오래된 스냅샷과 파일 지우기
```

## 그 프로젝트에 맞았을까
조사하면서 따져 보니, 파이썬 ETL 이 Iceberg 를 쓰려면 DataFrame 을 S3 에 올리고 Athena 로 MERGE 하는 흐름이 필요해 보였습니다. 늘어나는 복잡도와 비용을 생각하면 당시의 Delta Lake 선택도 이유는 있었습니다. Spark 를 쓰는 환경이라면 Iceberg 를 적극적으로 고려할 것 같습니다.

글을 정리하며 다시 확인해 보니 [PyIceberg](https://py.iceberg.apache.org/api/) 도 Spark 없이 append, overwrite, delete, upsert 를 지원합니다. 직접 써 보지는 않았지만, 다음에는 이 방법부터 확인해 보려고 합니다.

테이블 포맷을 고를 때는 코드에서 쓰기 편한지만 보지 말고, **운영에서 문제가 생겼을 때 무엇으로 고칠 수 있는지**도 같이 봐야겠다고 느꼈습니다.
