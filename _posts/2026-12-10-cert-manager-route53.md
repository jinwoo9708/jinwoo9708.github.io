---
layout: post
title: "Traefik 과 cert-manager, Route53 으로 인증서 자동 발급하기"
categories: data_engineering
tags: Kubernetes cert-manager Traefik Route53 TLS Rancher
description: VM 에 올린 RKE2 에서 DNS-01 방식으로 Let's Encrypt 인증서를 발급한 기록
---
[Rancher 를 고른 이유](/data_engineering/2026/12/10/rancher-kubernetes-platform.html)에 이어, 이번에는 인증서 부분입니다. VM 에 올린 RKE2 클러스터에서 Rancher 와 테스트 서비스에 HTTPS 를 붙였습니다.

## Traefik 에도 ACME 가 있는데 cert-manager 를 쓴 이유

| 항목 | Traefik 내장 ACME | cert-manager |
|---|---|---|
| 인증서 저장 | `acme.json` 파일 | Kubernetes `Secret` |
| 상태 확인 | Traefik 로그 | `kubectl get certificate` 등 |
| Ingress Controller 교체 | 인증서를 옮겨야 함 | 그대로 사용 |
| 역할 | 라우팅과 인증서를 같이 | 인증서만 |

많은 Helm Chart 가 cert-manager 연동을 옵션으로 제공한다는 점도 컸습니다. 그래서 Traefik 은 라우팅만, 인증서는 cert-manager 에 맡겼습니다.

## 왜 DNS-01 인가
Let's Encrypt 는 도메인 주인인지 확인한 뒤 인증서를 줍니다. HTTP-01 은 Let's Encrypt 가 서버에 직접 접속해야 하는데, 제 VM 은 사설 IP 라 밖에서 접속할 수 없었습니다. DNS-01 은 DNS 에 TXT 레코드를 만들어 확인하므로 사설망에서도 발급할 수 있습니다.

아래 도메인과 IP 는 예시로 바꿨습니다.

## 1. Traefik 설치
RKE2 의 기본 Ingress 는 끄고(`/etc/rancher/rke2/config.yaml` 의 `disable: rke2-ingress-nginx`) Traefik 을 NodePort 로 설치했습니다.

```bash
helm repo add traefik https://traefik.github.io/charts
helm repo update
kubectl create namespace traefik
helm install traefik traefik/traefik -n traefik \
  --set service.type=NodePort \
  --set ports.web.port=80 \
  --set ports.websecure.port=443 \
  --set ports.web.nodePort=31876 \
  --set ports.websecure.nodePort=30948
```

VM 에서는 HAProxy 로 80, 443 을 이 NodePort 에 연결했습니다.

## 2. cert-manager 설치

```bash
helm repo add jetstack https://charts.jetstack.io
helm repo update
helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace \
  --set crds.enabled=true
```

`crds.enabled` 는 cert-manager 1.15 부터의 옵션입니다. 그 전 버전은 `installCRDs=true` 를 씁니다.

## 3. Route53 키를 Secret 으로

```bash
kubectl create secret generic route53-credentials -n cert-manager \
  --from-literal=aws-access-key-id=<ACCESS_KEY> \
  --from-literal=aws-secret-access-key=<SECRET_KEY>
```

이 키에는 DNS 레코드를 바꿀 권한만 주는 것이 좋습니다. 필요한 IAM 정책은 [cert-manager 의 Route53 문서](https://cert-manager.io/docs/configuration/acme/dns01/route53/)에 있습니다.

## 4. ClusterIssuer

```yaml
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-route53
spec:
  acme:
    email: admin@example.com
    # 처음에는 테스트 서버로 확인한다
    server: https://acme-staging-v02.api.letsencrypt.org/directory
    # 확인이 끝나면 https://acme-v02.api.letsencrypt.org/directory
    privateKeySecretRef:
      name: letsencrypt-route53
    solvers:
      - dns01:
          route53:
            region: ap-northeast-2
            accessKeyIDSecretRef:
              name: route53-credentials
              key: aws-access-key-id
            secretAccessKeySecretRef:
              name: route53-credentials
              key: aws-secret-access-key
```

테스트 서버의 인증서는 브라우저가 신뢰하지 않습니다. 대신 발급 횟수 제한이 느슨해서 설정을 맞출 때 쓰기 좋습니다.

## 5. Rancher 는 인증서를 먼저 만들기
Rancher Helm Chart 는 자체 인증서 로직이 있어서, 어떤 Issuer 를 쓸지 헷갈리지 않게 **인증서를 따로 만들고 Secret 을 지정**했습니다.

```yaml
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: tls-rancher-ingress
  namespace: cattle-system
spec:
  secretName: tls-rancher-ingress
  issuerRef:
    name: letsencrypt-route53
    kind: ClusterIssuer
  dnsNames:
    - rancher.example.com
```

```bash
kubectl get certificate -n cattle-system   # READY 가 True 인지 확인
kubectl get challenge -A                   # 안 되면 여기서 진행 상태 확인

helm install rancher rancher-latest/rancher -n cattle-system \
  --set hostname=rancher.example.com \
  --set replicas=1 \
  --set ingress.ingressClassName=traefik \
  --set ingress.tls.source=secret \
  --set ingress.tls.secretName=tls-rancher-ingress \
  --set bootstrapPassword=<PASSWORD>
```

하위 클러스터의 노드를 붙이기 전에는 에이전트가 OS 의 인증서 저장소를 보도록 바꿨습니다.

```bash
kubectl patch settings.management.cattle.io agent-tls-mode \
  --type=merge -p '{"value":"system-store"}'
```

## 6. 일반 서비스는 annotation 한 줄
Rancher 와 달리 일반 서비스는 Ingress 에 annotation 만 붙이면 됩니다. 하위 클러스터에도 cert-manager, Secret, ClusterIssuer 를 같은 방법으로 만들어 두고, Helm Chart 값을 이렇게 줬습니다.

```yaml
ingress:
  enabled: true
  ingressClassName: traefik
  hostname: nginx.apps.example.com
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-route53
  tls: true
```

DNS 에는 `*.apps.example.com` A 레코드를 한 번 등록해 두면, 서비스를 추가할 때마다 레코드를 만들지 않아도 됩니다. 인증서는 서비스마다 따로 발급됩니다.

## 확인

```bash
kubectl get secret nginx.apps.example.com-tls \
  -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -issuer -dates
```

## 정리
- 사설망이라면 DNS-01 을 씁니다.
- 처음에는 Let's Encrypt 테스트 서버로 맞춥니다.
- Rancher 는 `Certificate` 를 먼저 만들고 `ingress.tls.source=secret` 으로 지정했습니다.
- 그 뒤로 서비스는 Ingress annotation 만으로 인증서가 붙습니다.
