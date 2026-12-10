---
layout: post
title: "개발자가 직접 배포하는 Kubernetes 환경: Rancher 를 고른 이유"
categories: data_engineering
tags: Kubernetes Rancher RKE2 RBAC 플랫폼
description: Docker Swarm 과 Kubernetes, Portainer 와 KubeSphere 와 Rancher 를 비교하고 PoC 한 과정
---
서비스가 늘어날 때마다 서버를 준비하고, 포트를 열고, Reverse Proxy 를 설정하고, 인증서를 발급하면 개발보다 환경 구성에 시간이 더 듭니다. 그래서 **개발자가 자기 영역 안에서 직접 배포할 수 있는 환경**을 만들 수 있는지 검토했습니다.

## 필요한 것
- 개발자가 직접 서비스를 배포한다.
- 팀이나 프로젝트 단위로 리소스를 나눈다.
- UI 에서 Kubernetes 리소스를 관리한다.
- 외부 접근은 Ingress 로 라우팅한다.
- HTTPS 인증서는 자동으로 발급하고 갱신한다.
- 작게 시작하고 나중에 HA 로 늘릴 수 있어야 한다.

자유롭게 배포하되 남의 리소스는 건드리지 못해야 했습니다. 자율과 통제가 같이 필요했습니다.

## Docker Swarm 과 Kubernetes
Docker Swarm 도 검토했습니다. 구조가 단순하고 Compose 기반으로 빠르게 시작할 수 있어서, 소규모 서비스라면 충분히 좋은 선택입니다.

| 항목 | Docker Swarm | Kubernetes |
|---|---|---|
| 구축 난이도 | 낮음 | 높음 |
| 운영 복잡도 | 낮음 | 높음 |
| 확장성 | 제한적 | 높음 |
| 생태계 | 제한적 | Helm, Operator, CRD 등 풍부 |
| 권한 관리 | 기본 수준 | Namespace, RBAC 로 세분화 |

다만 올라갈 것이 웹 서비스만이 아니었습니다. API 와 관리 화면 외에 Airflow, Trino, Redis, PostgreSQL 같은 데이터 쪽 컴포넌트도 함께 올라갈 수 있어서 Kubernetes 가 더 맞다고 판단했습니다.

## Kubernetes 만으로는 부족했다
Kubernetes 를 고른다고 개발 플랫폼이 되지는 않습니다. 테스트용 API 서버 하나를 올리려 해도 Deployment, Service, Ingress, Secret, Namespace 를 알아야 합니다. 개발자에게 `kubectl` 과 YAML 을 그대로 넘기는 건 플랫폼 제공이라기보다 학습 과제 전달에 가깝습니다.

운영하는 쪽도 클러스터 생성, 권한, 배포, 인증서를 전부 CLI 로 관리하기는 부담스러웠습니다. 위에 얹을 관리 도구가 필요했습니다.

## Portainer, KubeSphere, Rancher

| 도구 | 강점 | 걸리는 점 |
|---|---|---|
| Portainer | 가볍고 직관적, Docker 와 Kubernetes 지원 | 클러스터 라이프사이클 관리가 제한적 |
| KubeSphere | DevOps, 모니터링, CI/CD 등 기능이 풍부 | 운영 부담, 장기적인 정책 변화 |
| Rancher | RKE2, 멀티 클러스터, RBAC, Helm, UI 배포 | Rancher 자체도 운영 대상 |

Rancher 를 선택했습니다. 필요한 것이 모니터링 화면이 아니라 **개발자가 직접 배포하는 환경**이었기 때문입니다. 클러스터 생성과 등록, 사용자 권한, Project 와 Namespace 분리, Helm Chart 배포를 한곳에서 할 수 있었고, RKE2 클러스터를 만들고 관리할 수 있다는 점도 중요했습니다.

## 관리 클러스터와 서비스 클러스터 나누기
가장 중요하게 본 것은 Rancher 가 도는 클러스터와 서비스가 도는 클러스터를 분리하는 것이었습니다.

| 클러스터 | 하는 일 |
|---|---|
| Rancher Cluster | Rancher UI/API, 사용자와 권한, 하위 클러스터 관리 |
| User Cluster | 웹과 API, Airflow, 데이터 처리, 내부 도구 |

같이 두면 서비스의 자원 사용이나 장애가 관리 기능까지 번질 수 있습니다.

## Project 로 팀 나누기
Rancher 의 Project 는 Namespace 여러 개를 묶는 단위입니다. 팀마다 Project 를 주고 권한을 나눕니다.

| 사용자 | Project | 권한 |
|---|---|---|
| 데이터 팀 | 데이터 Project | Member |
| 웹 팀 | 웹 Project | Member |
| 데이터 팀 | 웹 Project | Read Only |

팀은 자기 Project 안에서 자유롭게 작업하고, 다른 팀 리소스를 실수로 지우는 일은 막을 수 있습니다.

## 접근 경로와 인증서
서비스 노출은 Ingress 하나로 통일하고 Ingress Controller 는 Traefik 을 썼습니다.

```
도메인(Route53) → NLB → Traefik → Service → Pod
```

인증서는 cert-manager 에 맡겼습니다. Traefik 은 라우팅, cert-manager 는 인증서로 역할을 나눈 것입니다.

## VM 으로 PoC
VM 환경에서 다음을 확인했습니다.

- RKE2 클러스터 구성과 Rancher 설치
- Rancher UI 에서 User Cluster 생성
- Project 기반 권한 동작
- Traefik Ingress 구성
- cert-manager 와 Route53 으로 인증서 자동 발급
- 테스트 서비스 배포와 HTTPS 접속

## 처음 구성과 목표 구성
처음부터 HA 로 가면 비용과 운영 부담이 커서, 작게 시작해 늘리는 방향으로 정리했습니다.

| 구분 | 처음 | 목표 |
|---|---|---|
| Rancher Cluster | 1대 | 3대 |
| User Cluster | Control Plane 1 + Worker 2 | Control Plane 3 + Worker 2 이상 |

## 남은 생각
검토하면서 느낀 것은 어떤 도구를 쓰느냐보다 **운영 구조를 어떻게 잡느냐**가 중요하다는 점이었습니다. 클러스터 분리, 권한, 접근 경로, 인증서까지 같이 정해져야 개발자가 실제로 쓸 수 있는 환경이 됩니다.
