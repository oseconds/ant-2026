# 뒷면을 열고 다시 측정하기

[관찰 기록으로 돌아가기](./README.md)

`experiment/silk-verso`는 [남은 간격 48c55f6](https://github.com/oseconds/ant-2026/tree/48c55f6e8b272c39cada212859ea1589976a84d9/experiments/aftersoil)에서 갈라졌다. [참고한 petal-wind-world](https://github.com/oseconds/ant-2026/tree/8400733ac9abd2abacae0d8cc425d69545e69766/static/petal-wind)는 같은 부모에서 갈라진 별도 실험이다. 그 브랜치의 소리와 영상, 청취 위치와 발아 전 압력을 다루는 코드를 참고했다. 그쪽의 코드, 음원, 꽃 포먼트, 꽃가루 합성기를 가져오지 않았다. 이 브랜치의 추가분은 `static/verso/`와 `experiments/verso/`에 있다.

## 열기

GitHub에서 [처음](./films/forest.html), [분홍 꽃](./films/near.html), [노란 꽃과 이웃](./films/across.html) 중 하나를 내려받아 브라우저에서 연다. **소리 켜기**가 유일한 조작이다. 각 파일에 코드와 오디오 작업 스레드가 들어 있다. 카메라, 음소거, 휴대폰의 가로세로 전환은 개미의 결정에 관여하지 않는다.

저장소 루트에서 직접 실행하려면 아래 명령을 쓴다. 기록 환경은 Node 24.22.3, Vite 6.4.3, Chromium 156, FFmpeg 7.1.5다.

```sh
npm ci
npm run dev -- --port 5173
```

| 시작점 | 주소 |
| --- | --- |
| 81번 세계의 흙부터 | http://127.0.0.1:5173/ant-2026/verso/index.html |
| 분홍 꽃 08:24 | http://127.0.0.1:5173/ant-2026/verso/index.html?view=near |
| 노란 꽃과 이웃 11:00 | http://127.0.0.1:5173/ant-2026/verso/index.html?view=across |
| 5009번 세계의 흙부터 | http://127.0.0.1:5173/ant-2026/verso/index.html?seed=5009 |

서버에서 중간으로 들어가면 그 시각까지 계산한다. 독립 실행판은 각각 493초와 649초의 세계를 복원하고, 화면에 보일 먹이 번지는 11초를 계산한 뒤 연다. 그 뒤의 동선과 음원은 저장하지 않는다. 초반 무음 구간에서도 세계는 흘러간다. 실시간 청취는 소리를 켰을 때의 표면에서 시작하므로 촬영본과 잔향의 첫 상태가 다를 수 있다.

## 어떻게 다시 흙에 닿는가

1. [Earth](../../static/aftersoil/earth.js)가 같은 뿌리에서 서로 다른 두 개미의 연속 접촉을 묶는다. 두 점은 24 이상 떨어져 있고 시간차는 4.5초 이하다. 원래 꽃이 떠난 뒤, 어느 한 점을 다시 밟으면 반대쪽으로 그 시간차를 두고 응답이 간다.
2. [Verso](../../static/verso/world.js)는 응답을 받을 살아 있는 뿌리가 없을 때 도착한 칸에 그 세기를 남긴다. 한 칸에 한 흔적만 가능하다. 더 강한 응답이 오면 바뀐다. 물과 흙의 공극이 많을수록 빨리 옅어진다. 그림에서 처음 보이는 11초의 먹 번짐과 그 뒤까지 남는 물질의 수명은 다르다.
3. 옮기는 중인 씨앗의 중심에서 거리 `r`인 흔적의 접촉률은 `max(0, 1 − r²/64)`다. 접촉률과 잔량의 곱이 0.035를 넘는 것 중 가장 큰 흔적 하나가 껍질에 묻는다. 한 프레임에 흙에서 빠지는 양은 잔량의 `1 − exp(−11 × 접촉률/30)`만큼이다. 껍질의 먹은 젖을수록 빨리 사라진다. 같은 씨앗을 다시 들어 옮기면 남아 있고 딸씨는 깨끗이 시작한다. 행위자의 번호와 혈연은 운반 조건에 없다.
4. [Skin](../../static/verso/skin.js)이 접촉 이후 이 씨앗이 받은 압력을 초당 30번 기록한다. 물고 가는 동안에는 껍질의 진동에서, 뿌리내린 동안에는 뿌리 떨림과 이웃에서 받은 힘에서 앞면의 압력 F를 얻는다. 옛 간격만큼 앞선 F가 뒷면의 B다. 없는 과거는 0이다. 간격은 초당 60번의 세계 시계로 정하고 프레임 사이의 값은 선형 보간한다.
5. 먹의 양을 m이라 하면 덮인 비율은 `d = 1 − exp(−24m)`, 휨은 `s = d(F − B)/2`다. 그래프에 그린 떨림은 `(1 − d)F + |s|`다. 뿌리의 맨 부분은 다음 두 이동 때에도 원래의 60 Hz 신호를 읽고 덮인 부분은 30 Hz에서 계산한 휨을 유지한다. [걸음](../../static/loam/world.js)은 거리 230 안쪽에서 이 값을 읽는다. 물기, 이웃, 방향, 짐과 흙이 함께 작용한다. 가까운 개미끼리 피하는 범위는 34다.
6. [Ear](../../static/verso/ear.js)가 바깥으로 미는 힘과 반대로 미는 힘을 나눈다. [Surface](../../static/verso/surface.js)는 같은 거친 결 위의 움직임을 48 kHz로 계산하고, 수분과 현재의 뿌리 상태에 따라 달라지는 아홉 진동 모드에 건넨다. 부드러운 뒷면에서 온 압력은 고역을 덜 자극한다. 양쪽에서 다른 위치의 진동을 읽는다. 발 마찰과 공간은 이전 실험의 것을 썼다. 개미가 듣는 값은 합성 전의 물리량이다. 마이크의 출력은 세계로 되먹이지 않는다.

## 재현과 검사

`BROWSER_EXECUTABLE_PATH`는 이 환경의 경로다. Playwright가 관리하는 브라우저를 쓰려면 경로 지정을 생략하고 `npx playwright install chromium`으로 준비한다. 영상은 FFmpeg의 libx264, AAC, FLAC 및 ffprobe를 사용한다. 아래 출력은 모두 저장소의 `dist` 아래에 생긴다.

```sh
export BROWSER_EXECUTABLE_PATH=/usr/bin/chromium
mkdir -p dist/verso
npm run build -- --outDir dist/verify
node --test --test-isolation=none experiments/{verso,aftersoil,understory,section,loam,silk-forest}/*.test.js
node experiments/verso/export.js
LISTEN_SECONDS=11 node experiments/verso/check.js
node experiments/verso/trace.js > dist/verso/trace.csv
node experiments/verso/moments.js
node experiments/verso/survey.js > dist/verso/loads.csv 2> dist/verso/totals.csv
node experiments/verso/fork.js > dist/verso/fork.csv
node experiments/verso/reach.js > dist/verso/reach.csv
node experiments/verso/neighbour.js > dist/verso/neighbour.csv
```

- `export.js`는 `dist/silk-verso.html`, `dist/silk-verso-near.html`, `dist/silk-verso-across.html`을 만든다. 저장소에는 각각 `films/forest.html`, `films/near.html`, `films/across.html`로 두었다.
- [trace.csv](./trace.csv)는 과거의 두 점과 새 껍질을 잇는다. `read`의 좌표는 밟힌 기록의 끝점, `brush`는 움직이는 씨앗 중심이다. `fibre`는 발과 실의 접촉, `root`는 그 힘이 중심에 닿은 시각이다. 각 초기값마다 개미와 씨앗의 번호는 다시 시작한다. 중간 상태에서 복원한 뒤 685초까지 매 프레임의 개미 상태, 모든 앞면 압력과 덮인 면의 기록을 처음부터 돌린 값과 대조한다.
- [moments.csv](./moments.csv)와 [그림](./moments.svg)은 두 순간 전후의 압력이다. [surface.csv](./surface.csv)는 같은 11초에서 앞면과 두 뒷면을 대조한다. 녹음 시점에만 대체한 압력은 이동에 쓰이지 않는다.
- [loads.csv](./loads.csv)의 한 줄은 한 껍질에 한 흔적이 처음 묻은 사건이다. `seed`는 세계 초기값, `origin`은 옛 씨앗, `coat`는 새 씨앗, `id`와 `use`는 흙의 기록과 사용 순번, `ticks`는 간격의 60분의 1초 단위 수다. `gone`은 읽을 때 원래 뿌리까지 없었음을 뜻한다. `age`는 기록 성립부터 읽기까지, `waited`는 응답 도착부터 부착까지 걸린 초다. `distance`는 응답 지점부터 처음 땅 위에서 관찰된 위치까지의 직선거리다. 종료 때까지 내려앉은 경우는 261회다.
- [totals.csv](./totals.csv)의 비율은 처음 4.5초를 채운 뒤 땅에 자리 잡은 껍질에서만 모았다. 654,659개의 표본에서 떨림 제곱합을 앞면 압력 제곱합으로 나눈다. 여러 씨앗이 동시에 있으면 따로 센다. 전체 비율은 네 세계의 분자와 분모를 각각 더해 구한다. `actual`은 36.02%, 0.2초 줄이거나 늘린 값은 36.37%와 36.85%, 일률적으로 0.85초를 쓰면 35.58%다. `other`는 같은 세계의 나머지 모든 접촉에서 간격을 하나씩 빌려 같은 압력 기록에 대입한 평균으로 36.09%다. 바뀐 간격으로 다시 걸어 본 통계는 아니다.
- [fork.js](./fork.js)와 [window.js](./window.js)는 81번 세계 512.30초 직후 두 번의 이동에서만 감각을 바꾼다. `restore125`와 `copy125`는 30773~30780번째 이동에서 7번 외의 개미에게 가는 빈 뿌리 125의 값을 두 실행 사이에 교환한다. `allMinusTick`과 `allPlusTick`처럼 1/60초만 바꾸어도 뒤의 운반자가 달라졌다. 특정 간격을 알아본다는 근거로 쓸 수 없다.
- [reach.js](./reach.js)는 5009번 세계의 40191~40204번째 이동 동안 81번 꽃의 뒷면만 감각에서 제외한다. [neighbour.js](./neighbour.js)는 4번에 대한 변경을 따로 검사한다. 10번이 이동할 때 이웃으로 읽는 4번의 위치만 두 실행 사이에서 교환한다. 첫 두 번의 이동은 상대 실행과 정확히 같아진다. 이 세계에서는 한 번의 이동 안에서 4번이 10번보다 먼저 움직인다. 이 순서와 좌표 반올림까지 포함한 결과다.

## 필름과 소리

[촬영 구간과 거리](./score.js)는 관찰을 마친 뒤 골랐다. 카메라는 미리 정했고 발걸음은 매번 다시 계산한다. `verso`의 세계 시간은 139~150, 154~161, 418~429, 441~466, 503~529초다. `inside`는 507~518초, `fork`는 508~523초와 544~554초, `hollow`는 641~685초다. `inside`와 `hollow`는 한 송이에 마이크를 붙인 독주다. 독립 실행판에서는 주위의 발과 꽃도 들린다.

아래 명령은 Bash에서 실행한다. `film.js`는 무음 원본이 이미 있으면 덮어쓰지 않으므로 새로 만드는 구간만 실행한다. `record.js`는 별도로 같은 세계를 돌려 스테레오 신호를 만든다. `master.js`는 컷 가장자리의 페이드와 청취 비교 세 구간의 공통 증폭을 처리한다.

```bash
export BROWSER_EXECUTABLE_PATH=/usr/bin/chromium
out=dist/verso
for piece in verso inside fork hollow
do
  node experiments/verso/record.js "$piece" "$out"
  node experiments/verso/film.js "$piece" "$out"
  node experiments/verso/master.js "$out" "$piece"
  bash experiments/verso/encode.sh "$piece" archive "$out"
  bash experiments/verso/encode.sh "$piece" mobile "$out"
done
ffmpeg -nostdin -f f32le -ar 48000 -ac 2 -i "$out/inside.f32" \
  -sample_fmt s32 -c:a flac -compression_level 8 -metadata title='같은 열한 초' "$out/archive/inside.flac"
bash experiments/verso/plates.sh "$out"
node experiments/verso/film.js hollow "$out/stills" stills
node experiments/verso/verify.js "$out"
for piece in verso inside fork hollow audio
do
  node experiments/verso/wrap.js "$piece" "$out" "$out/html"
done
node experiments/verso/playback.js "$out" "$out/html"
```

`archive`에서 소리가 든 MP4 네 편과 FLAC 한 편을 `films/`에 보관했다. 네 MP4는 각 20,000,000바이트 미만이다. 휴대폰용 HTML은 각 15,000,000바이트 미만이며 미디어를 담고 있어 오프라인에서 재생하고 따로 저장할 수 있다. `across.jpg`는 `stills/hollow-across.jpg`다.

## 확인한 범위

- 실의 숲 계열 40개 테스트와 빌드를 통과했다. 저장소의 `npm test`는 파일 54개 중 52개가 통과했다. `tests/ant-controller.test.js` 166행의 진입 방향, `tests/ant-renderer.test.js` 170행의 과거 마스크 검사에서 실패했다. 출발점인 48c55f6에서도 두 파일을 다시 실행해 같은 두 실패를 확인했다.
- Chromium에서 서버판과 독립판 세 종류를 각각 실행했다. 음소거, 재시작, 회전, 오디오 버퍼 연결, 두 순간의 압력, 독립판의 외부 요청 유무를 검사했다. 단독 세계와 촬영한 세계에서 해당 순간의 압력이 일치했다.
- 두 크기의 MP4 여덟 개를 끝까지 디코딩하고 프레임 수, 음성 길이, 스테레오, 색공간을 검사했다. 11초 비교의 각 330개 프레임은 재디코딩해도 세 번 모두 동일했다. 휴대폰 크기의 Chromium에서 다섯 HTML의 재생, 탐색, 종료, 저장 파일의 해시를 확인했다.
- 실제 휴대폰의 파일 열기, 운영체제별 오디오 지연, 장시간 발열은 확인하지 않았다. 네 세계와 골라 본 두 장면에서 개미의 의도나 일반적인 생물 행동을 추론할 수 없다.
