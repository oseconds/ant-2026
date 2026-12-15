# 남은 간격을 다시 실행하는 법

실험 브랜치 `experiment/silk-aftersoil`의 저장소 루트에서 실행한다. [첫 꽃 관찰판](./films/first.html)은 한 파일에 실행 코드를 모두 담았다. 이 파일만 내려받아 브라우저에서 열어도 된다. 이 기록은 Node.js 24와 Chromium, FFmpeg 7.1에서 만들었다. 실시간 화면에는 따로 녹음된 소리나 외부 이미지가 필요하지 않다.

## 실시간 관찰

```sh
npm ci
npm run dev
```

터미널에 표시된 개발 서버의 `/ant-2026/aftersoil/index.html`을 연다. 기본 포트라면 `http://127.0.0.1:5173/ant-2026/aftersoil/index.html`이다. **소리 켜기**를 누르면 그 순간의 소리를 듣는다. 음소거해도 개미는 떨림을 느낀다. 탭을 숨기면 관찰이 멈추고 다시 열면 그 자리에서 이어진다. 휴대폰 세로 화면에서는 판 전체와 좌우 소리의 기준을 함께 돌린다. 화면 높이가 540픽셀 이하인 가로 화면에서는 소리 버튼이 그림 옆에 온다.

| 주소 끝에 붙이는 값 | 시작 장면 |
| --- | --- |
| 생략 | 처음부터 흙 전체 |
| `?view=first` | 36초. 두 개미가 노란 꽃을 건드리기 직전 |
| `?view=return` | 930초. 같은 자리로 돌아오는 14번 |
| `?view=garden` | 584초. 3번과 13번이 있는 다섯 송이 |
| `?view=garden&paper=plain` | 같은 장면에서 먹만 숨긴 박편 |
| `?view=garden&study=fibre` | 뿌리실 가까이에서 듣기 |
| `?view=garden&study=coat` | 씨앗 껍질을 통해 듣기 |
| `?seed=317` | 다른 초기 배치 |

기본 음향은 `ink`이고 초기값은 `2026`이다. 중간부터 볼 때도 앞선 세계를 처음부터 계산한다. 특히 `return`은 첫 그림이 나오기까지 시간이 걸린다. 영상에서는 관찰 구간을 편집했고 실시간판의 시계는 건너뛰지 않는다.

## 오프라인 파일과 확인

```sh
node experiments/aftersoil/export.js dist/silk-aftersoil.html
node --test --test-isolation=none experiments/{aftersoil,loam,section,silk-forest,understory}/*.test.js
node experiments/aftersoil/check.js dist/silk-aftersoil.html
```

첫 명령은 카메라별로 독립 실행 HTML 네 개를 만든다. 저장해서 브라우저로 열면 된다. 브라우저 검증과 영상 촬영에는 Chromium이 필요하다. Playwright용 브라우저가 없다면 `npx playwright install chromium`으로 설치한다. 설치된 Chromium을 쓴다면 `export BROWSER_EXECUTABLE_PATH=/usr/bin/chromium`처럼 경로를 지정한다.

```sh
VIEW=garden LISTEN_SECONDS=70 node experiments/aftersoil/check.js dist/silk-aftersoil.html
```

오디오 예약 사이에 한 샘플보다 긴 틈이 생겼는지 검사한다. 이 검사는 실제 휴대폰 스피커의 응답이나 기기 자체의 재생 중단을 측정하지 않는다.

## 기록 다시 세기

```sh
node experiments/aftersoil/study.js > /tmp/aftersoil-study.csv
node experiments/aftersoil/omit.js all 0 > /tmp/aftersoil-omit.csv
node experiments/aftersoil/omit.js all 0.999 > /tmp/aftersoil-small.csv
node experiments/aftersoil/pressure.js > /tmp/aftersoil-pressure.csv
```

`omit.js`는 한 번의 개입마다 세계를 0초부터 재실행한다. 원래 관찰한 960초 안에 도착한 사건마다 이후 15초까지 비교하며, 필요한 경우 960초를 넘겨 계산한다. 전체 실험은 오래 걸린다. 첫 인수에 `2026`, `317`, `81`, `5009` 중 하나를 주면 그 초기값만 계산한다. 두 번째 인수는 새 뿌리에 전달할 압력의 비율이다. 기본값은 0이다.

```sh
for table in study omit small pressure; do
  diff -u "experiments/aftersoil/$table.csv" "/tmp/aftersoil-$table.csv"
done
node experiments/aftersoil/compare.js
```

`compare.js`는 저장소의 두 개입표를 서로 대조하고 각 초기값의 귀환 수가 전체 실험과 맞는지 확인한 뒤 `response.svg`를 만든다. 개미의 방향 전환이 누적되므로 런타임의 수학 함수나 시간 간격을 바꿨다면 먼저 `study.csv`의 경로 해시를 대조하는 편이 좋다.

압력을 손대지 않고 같은 개입 절차만 거치는 확인도 할 수 있다.

```sh
node experiments/aftersoil/omit.js 317 1 > /tmp/aftersoil-unchanged.csv
```

초기값 317의 25번 모두 `largestShift`가 0이었고 첫 채집의 출처도 같았다.

### 측정표 읽기

- `study.csv`에서 `lifetime`은 마모의 기준 시간, `returnGain`은 개입 전반의 귀환 계수다. 0인 행에서 `connected`는 압력을 실제로 주지 않아도 연결 가능한 경우를 센다. `other`는 두 발의 주인 외에 다른 개미가 읽은 횟수다. `gone`은 기록을 읽은 순간에 옛 뿌리가 세계에서 제거된 상태다. `p50`, `p95`, `oldest`는 기록의 나이이며 단위는 초다.
- `omit.csv`와 `small.csv`에서 `seed`는 세계 초기값이고 `reading`은 기록 번호와 읽힌 순번이다. `time`은 압력을 실제로 반영하는 30 Hz 계산 시점이다. 물리적 도착 시각과 최대 한 프레임 차이가 난다. `age`는 옛 간격이 완성된 뒤 발이 그 기록을 다시 건드릴 때까지의 시간이다.
- `receivers`는 원래 이 귀환을 받은 수, `adjusted`는 개입한 수다. `firstPressure`는 첫 수신자가 받던 압력이다. `largestShift`는 15초 동안 같은 개미의 두 위치 사이 거리가 가장 컸을 때의 값이다. `firstCell`은 한 마리라도 두 위치 차이가 흙 한 칸의 너비인 12단위에 이르기까지 걸린 초다. 빈칸은 15초 안에 그 거리에 이르지 않았다는 뜻이다. `moved`는 이 조건을 충족한 개미 수다.
- `paired`는 두 실행 모두에서 첫 채집의 출처가 개입 시점에 이미 살아 있던 자리인 개미 수다. `changed`는 이 중 출처가 달라진 개미 수, `other`는 출처가 바뀐 개미 중 기록을 밟은 개미를 제외한 수다. `picks`에 개미 번호, 원래 출처, 개입 후 출처 순으로 기록했다. 딸씨라면 어미 번호, 씨앗 자체를 들어 올렸다면 그 씨앗 번호를 쓴다.
- `pressure.csv`는 세로 영상에서 따로 고른 한 사건만 다시 실행한 표다. `firstPickupAt`은 13번이 처음 씨앗을 가져간 세계 시각이고 `elapsed`는 개입 이후의 경과 시간이다.

## 영상 다시 만들기

```sh
bash experiments/aftersoil/render.sh dist/aftersoil-render
```

사용하지 않은 출력 폴더를 지정한다. FFmpeg에 libx264, AAC, FLAC 인코더가 필요하다. 브라우저와 FFmpeg가 무음 영상, 48 kHz 부동소수점 소리, 보관용 MP4와 FLAC, 휴대폰용 MP4와 오프라인 HTML을 만든다. 마지막 단계에서는 네트워크를 끈 브라우저로 실제 재생과 탐색을 하고 저장한 파일의 SHA-256을 원본과 대조한다. 중간 파일까지 포함한 여유 공간이 필요하다.

[촬영표](./score.js)의 시간은 세계의 초 단위다. 그림과 소리는 같은 초기값을 독립적으로 재생한다. 그림은 시작 직전 11초간의 먹을, 소리는 그중 마지막 6초간의 진동을 미리 계산한다. 컷마다 종이와 녹음기를 새로 준비한다. 장면의 앞뒤에는 짧은 페이드만 적용한다. [마스터링 코드](./master.js)에 영상별 출력 이득과 음량 비교 보정값이 있다. 보관용 파일은 각각 20,000,000바이트 미만, 휴대폰 HTML은 영상이 포함된 상태로 각각 15,000,000바이트 미만이다.

## 두 발과 한 발을 따로 녹음하기

```sh
node experiments/aftersoil/interval.js dist/aftersoil-listen
ffplay -f f32le -ar 48000 -ch_layout stereo dist/aftersoil-listen/interval.f32
```

`interval.js`는 고정한 마이크에서 기록 17번에 해당하는 처음 두 접촉과 893.05초 뒤 첫 귀환을 분리한다. 같은 시점에 일어난 다른 발소리와 주변 씨앗 소리는 음향 출력에서만 뺐다. 첫 13초는 두 접촉이다. 다음 세 구간은 같은 귀환을 먹 없이, 먹만, 둘을 함께 켜고 각각 13초씩 녹음한 결과다. 방의 반사는 네 구간 모두 유지했다. 세 번째에서도 종이를 울릴 재료인 현의 파형을 계산한다. 귀에 직접 닿는 현의 소리만 껐다.

네 구간에 공통으로 9.4 dB를 더하고, 각각 마지막 0.8초에 짧은 페이드를 걸었다. 출력에는 각 구간의 표본 최댓값, 전체 제곱합 중 처음 2초를 제외한 부분의 비중, 제곱합이 가장 큰 0.25초 구간의 시작 시각이 표시된다. 이 수치는 청취자가 지각하는 음량이나 실제 잔향 시간과 구분한다. `render.sh`는 같은 데이터를 [24비트 FLAC](./films/interval.flac)으로 저장한다.

## 관찰 기록을 한 파일에 담기

```sh
node experiments/aftersoil/notebook.js dist/silk-notes.html
```

Pandoc 3와 FFmpeg로 두 문서, 스틸, 측정 그래프, 분리 녹음 네 구간과 첫 꽃 관찰판을 HTML 하나에 담는다. 휴대폰에서도 기본 오디오 플레이어로 네 소리를 따로 들을 수 있다. 영상, 음원 원본, 코드와 측정표 링크를 따라가면 GitHub가 열린다.
