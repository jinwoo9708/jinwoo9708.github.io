---
layout: post
title: "휴대폰으로 내 서버에서 개발하기: Claude Code 원격 접속 붙여두기"
categories: naru
tags: Claude_Code systemd tmux Oracle_Cloud
description: SSH 창을 닫아도, 서버를 재부팅해도 원격 세션이 살아 있게 만든 방법
---
Oracle 서버를 만들고 나니 욕심이 하나 생겼습니다. 노트북을 켜지 않고 휴대폰으로 서버의 코드를 고치고 배포까지 하고 싶었습니다.

Claude Code 에는 `claude rc`(Remote Control) 기능이 있습니다. 서버에서 켜 두면 휴대폰에서 그 서버의 Claude 에게 일을 시킬 수 있습니다. 설정은 저도 Claude 에게 맡겼고, 여기에는 막혔던 부분을 적어 둡니다.

## 창을 닫으면 같이 꺼진다
처음에는 SSH 로 들어가서 `claude rc` 를 실행했습니다. 잘 붙었는데, PowerShell 창을 닫으면 세션도 사라졌습니다. 접속이 끊기면 그 접속에서 띄운 프로그램도 정리되기 때문입니다.

필요한 건 세 가지였습니다.

1. 창을 닫아도 계속 돌아갈 것 → `tmux`
2. 서버를 재부팅해도 다시 뜰 것 → `systemd` 사용자 서비스
3. 로그인한 사람이 없어도 서비스가 살아 있을 것 → `linger`

## 서비스 파일
`~/.config/systemd/user/claude-rc.service` 입니다. 경로는 본인 서버에 맞게 바꾸면 됩니다.

```ini
[Unit]
Description=Claude Code Remote Control
After=network-online.target
StartLimitIntervalSec=0

[Service]
Type=forking
ExecStart=/usr/bin/tmux -L claude-rc new-session -d -s claude-rc -c /home/ubuntu/myproject "/usr/local/bin/claude rc --permission-mode default"
ExecStop=-/usr/bin/tmux -L claude-rc kill-server
Restart=always
RestartSec=60

[Install]
WantedBy=default.target
```

등록은 두 줄입니다.

```bash
sudo loginctl enable-linger ubuntu
systemctl --user daemon-reload && systemctl --user enable --now claude-rc
```

화면이 궁금하면 `tmux -L claude-rc attach` 로 들여다보고, `Ctrl+b` 다음 `d` 로 빠져나옵니다.

처음 여는 폴더는 이 폴더를 믿을 것인지 묻는 화면에서 멈춰 있습니다. 한 번은 직접 들어가서 답해야 합니다.

## 재부팅해 보니
마침 보안 업데이트 때문에 서버를 재부팅할 일이 있었습니다. 다시 켜진 뒤 확인해 보니 컨테이너들과 원격 세션이 알아서 올라와 있었습니다.

하나는 놓칠 뻔했습니다. `systemd-run` 으로 걸어 둔 일회성 알림 예약은 재부팅과 함께 사라졌습니다. 오래 남아야 하는 예약은 타이머 파일로 만들어 두어야 합니다.

## 코드를 고치고 배포하기
세션이 살아 있어도 코드가 없으면 소용이 없어서 개발 환경도 같이 맞췄습니다.

- 비공개 GitHub 저장소를 만들고, 서버에는 그 저장소에만 쓸 수 있는 배포 키를 등록했습니다.
- 서버의 개발용 폴더와 배포용 폴더를 따로 두었습니다.
- 테스트는 별도의 테스트 DB 컨테이너에서 돌립니다. 운영 DB 는 건드리지 않습니다.
- 배포 스크립트는 `master` 브랜치만 받아 주고, 배포 전에 DB 를 백업합니다.

휴대폰으로 시키다 보면 화면을 꼼꼼히 못 보고 "해 줘" 하게 됩니다. 그래서 사람이 실수해도 막아 주는 장치를 스크립트에 넣어 두는 게 마음이 편했습니다. 비밀번호나 키가 담긴 파일이 저장소에 올라가지 않는지도 처음에 확인해 두어야 합니다.

## 지금은
집 PC 가 꺼져 있어도 휴대폰으로 고칠 것을 말하면 서버에서 수정하고 테스트하고 배포합니다. 남은 PC 의 역할은 DB 백업을 받아 두는 정도입니다.
