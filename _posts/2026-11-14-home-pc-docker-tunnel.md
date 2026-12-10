---
layout: post
title: "집 PC 한 대로 서비스 운영하기: Docker Compose + Cloudflare Tunnel"
categories: naru
tags: Docker Cloudflare_Tunnel Caddy
description: 포트포워딩 없이 집 PC 를 공개하는 구성
---
> 이후 서버를 Oracle Cloud 로 옮겼습니다. 이유와 과정은 [Oracle Cloud 무료 A1 서버를 만든 기록](/naru/2026/12/10/oracle-a1-capacity.html)에 있습니다.

## 구성
```
브라우저 ─HTTPS→ Cloudflare ─터널→ cloudflared ─→ web(Caddy :3000)
                                                ├─ /api/* → api(FastAPI :8000)
                                                └─ 나머지 → frontend(Next.js :3000)
                                                              db(PostgreSQL, 외부 비공개)
```
- **포트포워딩이 필요 없다**: cloudflared 가 밖으로 연결을 맺기 때문에 공유기 설정 없이 공개됩니다.
- DB 포트는 호스트에도 열지 않고, 로컬 확인용 포트는 `127.0.0.1` 에만 엽니다.
- 비밀값은 전부 `.env` (저장소에 없음).

## 게이트웨이(Caddy)에서 하는 일
- 경로별 라우팅(`/api` ↔ 화면)
- 보안 헤더(`X-Frame-Options`, `nosniff`, `Referrer-Policy` …), 요청 본문 크기 제한
- `trusted_proxies private_ranges` + `X-Real-IP` → 로그인 시도 제한이 실제 사용자 IP 기준으로 동작
