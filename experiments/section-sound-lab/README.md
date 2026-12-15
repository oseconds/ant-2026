# Section Sound Lab · 실의 숲 · 박편 공명실

기존 박편(`static/section/`)의 빛이 비치는 한지 바닥, 반투명 잎맥 양귀비 꽃, 수지상 뿌리, 개미와 씨앗 시각 자산을 **그대로 유지·직접 재사용**하면서,
1) **세 가지 관계 규칙**(개미↔개미, 개미↔꽃, 개미↔씨앗)을 확장하고,
2) **소리의 근원을 어디에 둘 것인가**를 3가지 대조 패러다임으로 오디오 렌더·직접 청취 비교(`sound_lab_v1` → `v2` → `v2b`)해 가장 설득력 있는 방향으로 통합한 독립 실험입니다.

## 실행 방법

```powershell
node experiments/section-sound-lab/serve.js
```

브라우저에서 `http://127.0.0.1:4177/section-lab/` 을 열고 **`소리 켜기`** 를 누릅니다.

- 특정 계절/시점으로 바로 이동해서 관찰하려면 URL 파라미터를 사용할 수 있습니다:
  - `?seed=2026` (기본, 00:00 이슬)
  - `?seed=2026&start=88` (만개)
  - `?seed=2026&start=175` (마른 박편 · 휴면 꽃)
  - `?seed=2026&start=252` (늦비)

## 검증 및 오프라인 오디오 렌더

```powershell
# 5종 자동 테스트 (결정론, 박편 시각 계약, 관계·4계절 생태, 오디오 다이나믹/NaN, 잔향 감쇠)
node experiments/section-sound-lab/world.test.js

# 헤드리스 Chromium 실실행 검증 (콘솔 에러 0, Web Worker 48 kHz PCM 스케줄링 확인, 스크린샷 저장)
node experiments/section-sound-lab/check.js

# 4개 계절 구간 48 kHz 스테레오 WAV 오프라인 렌더
node experiments/section-sound-lab/render_lab.js
```

## 핵심 구성

- `static/section-lab/world.js`: `RelationalSectionWorld` — 개미↔개미(인사, 씨앗 건네기·숙성, 탠덤 동행과 호켓 대화), 개미↔꽃(꽃심 체류로 활 켜듯 막 공명, 밀집 과열→파열, 건기 휴면 표본→깨어남, 이웃 꽃 실제 뿌리 가지를 휘게 만드는 공명 중계), 개미↔씨앗(고정 피치/안료 기억 캡슐, 빈 턱 탐색자↔씨앗 운반자의 관점 전환), 4계절 생태 순환(이슬·만개·마른 박편·늦비).
- `static/section-lab/sound.js`: `SectionSoundEngine` (48 kHz) — 초근접 마른 한지/뿌리 섬유 폴리 + 꽃 안료별(진홍·올리브·자두·황토) 활 켜는 반투명 꽃막 + 절제된 펠트 피아노/우드/유리 배음 관계 발화 + 4.73초/7.19초 비대칭 열화 한지 기억 테이프 루프 + 8채널 Hadamard 잔향실.
- `static/section-lab/draw.js`: `static/section/{ground,root,flower,ant,ink}.js` 직접 재사용 + 극도로 절제된 한지/먹빛 보조 단서(공명할 때 배어나오는 투광, 휴면 꽃의 한지 눌림 베일, 탠덤 실선, 물번짐 링).
- `static/section-lab/worker.js`, `app.js`, `index.html`: 메인 스레드 30 Hz 시뮬레이션·렌더와 Web Worker 48 kHz PCM 오디오 락스텝 실행.
