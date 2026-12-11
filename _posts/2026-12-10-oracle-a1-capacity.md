---
layout: post
title: "Oracle Cloud A1 Out of host capacity 해결: 자동 재시도로 12시간 만에 생성"
categories: naru
lastmod: 2026-12-11 09:00:00 +0900
tags: Oracle_Cloud Always_Free A1 Out_of_host_capacity PowerShell 자동화
description: Oracle Cloud 무료 A1 서버가 Out of host capacity 로 안 만들어질 때, 자동 재시도 스크립트와 AI 에게 시키는 프롬프트
---
Oracle Cloud 무료 A1 서버를 만들다가 `Out of host capacity` 를 만났다면, 먼저 이것만 보세요. 콘솔에서는 `Out of capacity for shape VM.Standard.A1.Flex` 처럼 보이기도 합니다.

- **원인:** 설정이 틀린 게 아니라, 그 순간 무료로 줄 자리가 없는 것입니다.
- **해결:** 자리가 날 때까지 생성 요청을 자동으로 반복했습니다.
- **결과:** 약 150번 시도해 처음부터 약 11시간 45분 만에 만들어졌습니다(뭄바이 리전). 걸리는 시간은 때와 리전에 따라 다를 수 있습니다.

## Out of host capacity 해결: AI 에게 시키기
직접 따라 하기 번거로우면 Claude Code 같은, 내 PC 에서 명령을 실행하는 AI 에게 아래를 그대로 붙여넣으세요. Windows 기준입니다.

```text
Oracle Cloud Always Free A1 서버(VM.Standard.A1.Flex, 2 OCPU, 12GB)를 만들고 싶은데
Out of host capacity 가 나. 아래 저장소의 launch.ps1 로 자동 재시도하게 해줘.
https://github.com/jinwoo9708/oci-a1-retry

순서
1. README 와 launch.ps1 을 먼저 읽고, 무엇을 하는 스크립트인지 설명해줘.
2. OCI CLI 설치와 API 키 설정을 도와줘. 내가 콘솔에서 눌러야 하는 건
   어디를 누르는지 알려줘.
3. 내 홈 리전을 확인해. 스크립트는 뭄바이(ap-mumbai-1) 기준이라, 다른 리전이면
   $region, dry run 의 AD 값, 리전 확인 오류 문구를 같이 바꿔.
4. launch-settings.example.json 을 launch-settings.json 으로 복사해 값을 채워.
   compartmentId 는 tenancy OCID 를 쓰고, 서브넷이 없으면 만드는 법을 알려줘.
   runtimeDir 폴더는 미리 만들어.
5. -Mode Check 로 점검하고 결과를 보여줘.
6. 내가 확인한 뒤에만 -Mode Start 를 실행해.

지킬 것
- API 키와 SSH 개인 키 내용은 화면에 출력하거나 채팅에 붙여달라고 하지 마.
- 키와 설정 파일은 git 이나 클라우드 동기화 폴더에 두지 마.
- 무료 한도를 넘는 사양이나 유료 리소스는 만들지 마.
- 재시도 간격을 더 짧게 바꾸지 마. 429 가 나서 더 느려져.
```

스크립트는 작업 스케줄러로 돌기 때문에 **PC 가 켜져 있고 로그인한 상태**여야 합니다. 5일이 지나면 스스로 멈춥니다.

## OCI CLI 로 A1 인스턴스 자동 생성 직접 하기
1. OCI CLI 를 설치하고 API 키 설정(`config`)을 만듭니다.
2. [저장소](https://github.com/jinwoo9708/oci-a1-retry)를 받아 `launch-settings.example.json` 을 `launch-settings.json` 으로 복사하고 값을 채웁니다. `runtimeDir` 폴더는 미리 만듭니다.
3. 점검합니다. 아무것도 만들지 않습니다.
4. 시작하고, 상태를 확인합니다.

```powershell
.\launch.ps1 -Mode Check  -OciPath <oci.exe 경로>
.\launch.ps1 -Mode Start  -OciPath <oci.exe 경로>
.\launch.ps1 -Mode Status
.\launch.ps1 -Mode Stop     # 멈출 때
```

## Oracle Cloud A1 생성에서 자주 묻는 것
**429(TooManyRequests)가 나면?** 요청이 너무 잦다는 뜻입니다. 스크립트는 5분 쉬었다가 다시 시도합니다.

**서버가 두 개 만들어지지 않나?** 같은 이름의 인스턴스가 있는지 확인하고, 있으면 멈춥니다.

**비용이 드나?** Always Free 사양으로 만들었습니다. 본인 계정의 요금제와 무료 한도는 먼저 확인하세요.

## 왜 Oracle Cloud 로 옮겼나
처음에는 집에 있는 윈도우 PC 에서 서비스를 운영했습니다. 그런데 윈도우 업데이트가 걸리는 등 PC 가 꺼지는 일이 잦아서, 서비스가 안 되는 경우가 가끔 있었습니다. 항상 켜져 있는 서버가 필요해서 Oracle Cloud 의 무료 A1 서버로 옮기기로 했습니다.

## 문제
- 목표는 Always Free의 `VM.Standard.A1.Flex`(2 OCPU, 메모리 12GB)를 뭄바이 리전에 만드는 것이었습니다.
- 콘솔에서 만들면 `Out of host capacity`(HTTP 500)로 거절됩니다. 빈 자리가 언제 나는지 알 수 없어서 손으로 계속 누르는 방식은 현실적이지 않았습니다.

## 시도 1: Resource Manager(Terraform 스택) 재시도
- 실패한 스택에 대해 Plan → Apply를 반복하는 PowerShell 스크립트를 작업 스케줄러에 걸었습니다.
- 한 번 도는 데 Plan 약 1분 + Apply 약 1.5분이 걸렸고, 세 번 모두 용량 부족으로 실패했습니다.
- 중간에 `create-plan-job`이 429(TooManyRequests)를 돌려줘서 10분씩 쉬어야 했습니다.
- 세 번째 시도 뒤에는 상태 파일을 덮어쓰는 단계에서 예외가 나 스크립트가 멈췄습니다. (원인은 확인하지 못했습니다.)

## 왜 방식을 바꿨나: 시도 횟수가 너무 느렸다
자리가 나는 순간을 잡는 게 목표라서, **얼마나 자주 두드릴 수 있는가**가 핵심이었습니다. 시도 1은 구조상 한 번에 오래 걸렸습니다.

- Plan(약 1분) → 검증 → Apply(약 1.5분) → 실패 후 5분 대기. 한 번 시도하는 데 약 10분이 걸렸습니다.
- Plan 요청이 429(TooManyRequests)를 받으면 10분을 더 쉬어야 했고, 실제로 두 번째와 세 번째 시도 사이는 약 20분이 벌어졌습니다.
- 그래서 30분 동안 Apply가 3번밖에 나가지 않았습니다.

인스턴스 생성 호출 자체는 한 번에 몇 초면 끝납니다. Terraform 단계(Plan, 검증, Apply)가 시간의 대부분이었으므로, 이 단계를 빼고 생성 API를 직접 부르기로 했습니다. 직접 부르는 방식은 시도 사이가 약 3분(1번 시도 + 2분 휴식)이었고, 약 9시간 반 동안 150번쯤 시도했습니다. 같은 시간이면 시도 1 방식의 몇 배가 넘는 횟수입니다.

## 시도 2: `oci compute instance launch` 직접 재시도
Terraform 단계를 빼고 인스턴스 생성 API를 직접 부르는 `launch.ps1`로 바꿨습니다. 설계 원칙은 이렇습니다.
- **1분에 한 번만 시도**: 스케줄러가 매분 `Tick`을 실행하고, 한 번에 한 번만 시도합니다.
- **쉬어 가기**: 용량 부족이면 2분 쉽니다. 스크립트 주석에는 "연속 3번 요청하면 항상 429가 나서 10분을 쉬게 된다"고 적어 두었습니다.
- **일시 오류 구분**: 429·5xx·연결 오류는 상태를 보존한 채 재시도하고(429면 5분 대기), 연속 10번이 넘으면 멈춥니다.
- **중복 생성 방지**: 5번에 한 번 같은 이름의 인스턴스가 이미 있는지 확인합니다. 조회도 API 호출량을 쓰기 때문에 매번 하지 않았습니다.
- **상태 파일 쓰기 재시도**: 저장이 실패하면 0.3초 간격으로 최대 8번 다시 씁니다.
- **동시 실행 방지**: 뮤텍스로 한 번에 하나만 돕니다. 마감(5일)이 지나면 스스로 멈춥니다.
- **비밀값 분리**: API 키와 SSH 키는 OneDrive와 git 밖에 두고, 설정 파일에는 경로만 적었습니다.
- **사전 점검**: 시작 전에 홈 리전, 서브넷, 이미지를 확인하고, 일부러 잘못된 AD와 shape으로 호출해서 "요청이 서버까지 가고 거절되는지"를 확인합니다. 실수로 서버가 만들어질 일이 없는 점검입니다.

## 결과
| 구분 | 시각(KST) |
|---|---|
| 첫 시도(시도 1 시작) | 12/9 20:18 |
| 직접 생성 방식 시작 | 12/9 22:29 |
| 인스턴스 생성 성공 | 12/10 08:02 |

- 처음 시도부터 약 11시간 45분, 직접 생성 방식으로 바꾼 뒤에는 약 9시간 반 만에 만들어졌습니다.
- 직접 생성 방식은 약 150번 시도했고, 로그에 용량 부족이 107번, 일시 오류(429 등)가 32번 남았습니다.
- 생성된 서버는 Ubuntu, ARM(Neoverse-N1) 2코어, 메모리 12GB입니다.

## 배운 점
- 무료 A1은 "만드는 데 실패하는 것"이 정상 상황이라, 재시도 간격과 쉬는 시간을 호출 제한에 맞춰야 합니다.
- 429를 피하려면 많이 두드리는 것보다 천천히 오래 두드리는 편이 낫습니다.
- 자동 재시도는 반드시 "이미 만들어졌는지"를 확인하는 안전장치(중복 방지)와 마감 시간이 있어야 합니다.

## 이어서 읽기
- [집 PC 한 대로 서비스 운영하기: Docker Compose + Cloudflare Tunnel](/naru/2026/11/14/home-pc-docker-tunnel.html)
- [휴대폰으로 내 서버에서 개발하기: Claude Code 원격 접속 붙여두기](/naru/2026/12/10/claude-remote-dev.html)
