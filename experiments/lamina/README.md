# 실의 숲 · 박편 공명 (Lamina)

빛이 투과하는 식물 표본 슬라이드(**박편**, `static/section/`)의 미학을 유지하면서, 개미·씨앗·뿌리·수분층의 물리적 상호작용이 **사중 물성 공명과 모세관 동조 합창**으로 직접 울리도록 새로 설계한 독립 생성형 시청각 시뮬레이션입니다.

> 기존 `improve_generative_audio_silk` 브랜치와 `static/section/`, `static/loam/`, `static/aftersoil/` 등의 기존 코드는 그대로 보존하고, 분리된 브랜치(`experiment/silk-lamina-audio`)와 독립 경로(`static/lamina/`, `experiments/lamina/`)에서만 작업했습니다.

## 실행 방법

### 1. 별도 설치 없이 바로 실행 (권장)

```bash
node experiments/lamina/serve.js
```

브라우저에서 출력된 주소를 엽니다:

```text
http://127.0.0.1:4179/lamina/index.html
```

### 2. Vite 개발 서버로 실행 (`node_modules`가 설치된 환경)

```bash
npm run dev
```

브라우저에서 `/ant-2026/lamina/index.html`을 엽니다.

### 3. URL 쿼리 파라미터

- `?seed=2026` (또는 `317`, `81` 등 임의의 숫자)
- `?mode=lamina` (`lamina` | `vitreous` | `subsoil` | `micro`)
- `?view=full` (`full` | `micro`)
- `?start=120` (초 단위로 성숙한 개화 시점부터 시작)

예시: `http://127.0.0.1:4179/lamina/index.html?seed=317&mode=vitreous&start=110`

### 4. 조작 방법

- **소리 켜기 / 끄기**, **음량** 슬라이더, **일시정지** (`Space`)
- **청취 모드 전환** (`1`~`4` 단축키 지원):
  - **박편 공명 (`lamina`)**: 네 가지 물성 공명, 비단 현, 동조 합창, 수분 잔향이 균형을 이루는 기본 세계
  - **유리 현 (`vitreous`)**: 느린 어택의 유리 하프 배음, 동조 합창, 모세관 이슬과 옥타브 잔광이 돋보이는 투명한 공간
  - **토양 맥 (`subsoil`)**: 적토 목질의 깊은 저음 울림과 팽팽한 뿌리 튕김, 흙 위 발걸음이 도드라지는 따뜻한 밤의 세계
  - **접사 청취 (`micro`)**: 슬라이드 표면을 2.5배 확대한 현미경 시점과 근접 수음 원근감
- **슬라이드 클릭**: 원하는 지점에 이슬 방울을 떨어뜨려 가까운 뿌리와 꽃을 직접 울릴 수 있습니다.

## 설계 개요: 개미 · 세계 · 사운드의 인과 구조

기존 `section`이 비음정 필터 노이즈(`slip`/`grit`)에 머물러 시각적 깊이에 비해 단조로웠던 점과, `understory`/`aftersoil`의 저역 지속 공명이 성숙기에 뭉개지던 한계를 관찰한 뒤, `loam`의 맑은 여백과 종 분화 감각을 출발점으로 아래 다섯 가지 메커니즘을 결합했습니다.

1. **시각 색소와 1:1로 대응하는 4종 물성 공명체 (`static/lamina/world.js`, `flower.js`, `sound.js`)**
   - `적토 · 목질` (Terracotta): 낮은 목질·도기 마림바 공명 (`~90–185 Hz`)
   - `회녹 · 운모유리` (Sage Mica): 느리게 피어나는 유리 하프·맥놀이 배음 (`~230–520 Hz`)
   - `자주 · 비단현` (Plum Silk): 분산성 팽팽한 비단·고토 현 (`~170–360 Hz`)
   - `호박 · 송진종` (Amber Resin): 5도·옥타브 배음이 겹치는 가믈란 계열 송진 종 (`~130–260 Hz`)
   - 꽃이 떠난 빈 뿌리(`empty`)는 속이 빈 마른 대나무·박 울림으로 변하며, 세대가 이어질 때 16% 확률로 인접 물성으로 변이합니다.
2. **모세관 순정률 동조 (`Capillary-Harmonic Entrainment`)**
   - 습윤한 흙과 맞닿은 뿌리 이음새(`seams`)를 공유하는 인접 꽃들은 물리적 크기 기반 음정을 유지하되 최대 ±8% 범위에서 자연 순정률 음정비(`JUST_RATIOS`) 쪽으로 서서히 끌어당겨집니다. 반대로 흙이 마르거나 꽃이 떠난 빈 뿌리는 미세하게 미분음적으로 풀려 내려갑니다.
3. **지연 동조 공명 연쇄 (`Sympathetic Cascades`)**
   - 개미 발이 뿌리를 튕겨 꽃 본체에 도달하면, 습윤한 이음새와 화성적 정렬이 높은 이웃 꽃으로 수분 속도에 비례한 지연(`0.18–1.05s`)을 두고 공명이 번집니다. 화면에는 아주 얇은 안료·상아빛 동조 호(`arcs`)와 메니스커스 물결(`ripples`)로, 소리에서는 스테레오 맥놀이 유리 화음(`SympathyVoice`)으로 나타납니다.
4. **팽압 이슬과 건조 미세 균열 (`Dew` & `Crack`)**
   - 토양 수분 전선(`Soil.advance`)의 변화에 따라 개미가 지나가지 않는 자리에서도 젖은 꽃잎의 모세관 이슬 방울(미네르트 상향 처프, `DewVoice`)과 마른 빈 뿌리의 건조 미세 균열(`CrackVoice`)이 자발적으로 일어납니다.
5. **피로도 기반 호흡과 공간 잔향 (`LaminaSpace`)**
   - 개미는 최근 울림과 동조 잔광에 끌리되, 한 꽃의 음향 피로도(`18s` 감쇠)가 쌓이면 자연스럽게 흩어지며, 각 꽃의 재울림 불응기와 동시 발음 밀도 조절이 겹쳐 성숙한 숲에서도 맑은 여백이 유지됩니다.
   - 오디오 합성은 브라우저 Web Worker(`static/lamina/worker.js`)에서 48 kHz로 실행되며, 145 Hz 로우컷 + 3단 올패스 + 8채널 Hadamard FDN + 개화도 연동 옥타브 쉬머 잔향(`static/lamina/space.js`)을 거칩니다.

## 검증 및 오프라인 오디션 스크립트

- 단위·결정성·PCM 안전성 테스트:
  ```bash
  node --test experiments/lamina/world.test.js
  ```
- 오프라인 WAV 렌더링 (초기 / 개화 / 성숙 / 4개 모드 / 다중 시드):
  ```bash
  node experiments/lamina/audition.js <출력폴더>
  ```
- 실제 Chromium 실행·오디오 워커 스케줄링·스크린샷 검증:
  ```bash
  node experiments/lamina/check.js <출력폴더>
  ```
