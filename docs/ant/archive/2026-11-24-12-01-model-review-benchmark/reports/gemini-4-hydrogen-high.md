Analyzed SKILL.md:L1-88
Analyzed README.md:L1-495
Analyzed world-model.md:L1-472
Ran check git commit and status
Analyzed README.md:L1-495
Ran list src and docs/ant files
Ran list src files and evidence/daily directories
Analyzed AntController.js:L1-777
Analyzed TrailPlateBirth.js:L1-715
Analyzed MaterialStratigraphy.js:L1-471
Analyzed SurfaceField.js:L1-191
Analyzed AntAgent.js:L1-91
Analyzed PheromoneField.js:L1-240
Analyzed GaitController.js:L1-303
Analyzed ColonyActivation.js:L1-81
Analyzed SurfaceAudioBridge.js:L1-375
Analyzed compileSurfaceTopology.js:L1-427
Analyzed AntEnvironmentAudioBridge.js:L1-140
Analyzed AudioEngine.js:L1-143
Ran find worklet and top-level files
Analyzed LocalOccupancy.js:L1-211
Analyzed GasterDeposition.js:L1-132
Analyzed AntRenderer.js:L1-714
Analyzed surface-plate.worklet.js:L1-800
Analyzed main.js:L1-416
Analyzed AntAudioBridge.js:L1-201
Analyzed BodyPoseController.js:L1-94
Analyzed surface-plate.worklet.js:L774-999
Analyzed 2026-10-13-persistent-world-reassessment.md:L1-249
Analyzed 2026-11-02-generative-art-direction.md:L1-34
Analyzed REPORT.md:L1-96
Analyzed README.md:L1-49
Analyzed REPORT.md:L1-123
Analyzed REPORT.md:L1-154
Analyzed README.md:L1-175
Analyzed README.md:L1-92
Analyzed README.md:L1-94
Analyzed README.md:L1-91
Analyzed README.md:L1-88
Analyzed documentViews.js:L1-171
Analyzed definitions.js:L1-54
Analyzed README.md:L1-167
Analyzed README.md:L1-116
Ran check files in key evidence folders
Analyzed README.md:L1-91
Analyzed README.md:L1-67
Analyzing README.md:L1-800
Analyzed README.md:L1-95
Analyzed README.md:L1-35
Analyzed README.md:L1-67
Analyzed README.md:L1-125
Analyzed 2026-10-31-materialization-production-shaped-x-shadow.md:L1-29
Analyzed README.md:L1-99
Analyzed README.md:L1-132
Analyzed README.md:L1-97
Analyzed plate.worklet.js:L1-150
Analyzed README.md:L1-34
Analyzed README.md:L1-73
Analyzed Lab.js:L1-94
Ran verify hardness usage and nodule rendering · Exited with code 1
Ran check usage of thickness and depth fields

**판정: 현재 구현(`6dc73380b1985102bc2fb50da8963a7de5a89c71`)은 목표인 '결과를 지정하지 않는 인과적 제너레이티브 세계'를 행동 수준에서만 부분 충족하며, 물질 형성과 소리 계층에서는 구조적으로 충족하지 못한다.**

새 행동·생명력·음향기후 메커니즘을 추가할 시점이 아니다. 기존 코드 안에 이미 연결 직전까지 작성된 인과 채널들이 클램프·전역 평균·무시된 페이로드로 단절되어 있고, 음향 엔진은 성숙 시 실시간을 유지하지 못한다.

---

### 1. 현재 구현의 핵심 인과 구조 재구성 (확인된 사실)

기준 커밋 검증: 로컬 `HEAD`는 `6dc73380b1985102bc2fb50da8963a7de5a89c71`이며 작업 트리는 깨끗하다.

1. **이동·모집·화학 기억**
   - [AntController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js#L40-L59), [ColonyActivation.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/ColonyActivation.js#L1-L48): 개미(목표 8–28마리)는 고정 원점 `(0.5, 0.72)` 반경 `0.018`에서 생성된다. 귀소 규칙은 없으며 `[0,1]²` 경계 이탈 시에만 퇴장한다([AntController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js#L39-L40), [L394](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js#L394)).
   - 초기 방향 `spawnHeading`([AntController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js#L493-L501)): 직전 완료 tick에서 `0.018 < r <= 0.085`, 속도 `>= 0.008`, 외향 조건을 만족하는 생존 개미가 3마리 이상이고 합벡터 `R > 1e-9`면 평균 외향 `φ` 주위로 퍼짐 `w = π - (π - 0.3)R`을 좁힌다. 미만이면 완전 등방성이다.
   - [PheromoneField.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/PheromoneField.js#L1-L26): `316×316` 격자, 반감기 `15 s`, 저장 상한 `8`이며 5방향 광역 센서와 3밴드 국소 센서를 통해 조향·추종·분비 강화(`reinforcementGain = 5`)에 입력된다.

2. **보행·기계적 기억·물질 탄생·층서**
   - [GaitController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/GaitController.js#L1-L105): 이동 거리 기반 삼각 보행(`stride = 0.036 ± 8%`)마다 `FOOT_CONTACT`를 발생시킨다. 개별 접촉 강도는 개미 ID 해시로 고정된 `0.035 ± 4%`다([GaitController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/GaitController.js#L134-L135)).
   - [SurfaceField.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/SurfaceField.js#L1-L60): `96×96` 격자에 다짐(`compaction`)을 `c + (1 - c) * 0.025 * weight`로 누적하고 반감기 `1800 s`로 감쇠한다. 반환값 `{ compaction, hardness, footprintRadius, strengthTransfer }`는 오디오 브리지로만 전달되며 [AntController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js#L410-L418)의 이동·보행 계산에는 전혀 입력되지 않는다.
   - [TrailPlateBirth.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/TrailPlateBirth.js#L190-L430): 1초마다 화학 EMA(`τ = 20 s`, `v/(v + 0.04) >= 0.30`)와 지지력(`sampleSupport >= 0.015`) 마스크에 Zhang-Suen 세선화를 적용한다. 고정 `sourceAnnulus`(`r ∈ [0.055, 0.115]`)와 `nearObservationBoundary <= 0.05`를 동시에 잇는 요소만 Dijkstra 최단경로(`geodesicLength >= 0.30`)로 추출한다. `20 s` 지속·`10 s` 전역 간격·`90 s` 동일 회랑 휴지기·신규 발접촉 `30`회를 통과하면 불변 Plate(`maxBirths = 256`)가 탄생한다.
   - [MaterialStratigraphy.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/MaterialStratigraphy.js#L40-L155): 추가 전용(`append-only`)으로 셀별 `columns` 스택을 쌓는다. 겹침 수 `>= 4`(매몰 `>= 3`), `compaction >= 0.55`, `localFootLoad >= 200`, 무갱신 `30 s`, 기존 Nodule 근접 배제를 통과하면 `buried-sphere`(`maxNodules = 32`)가 탄생한다.
   - **현재 생산 분포(G + A/D + outgoingFlow, 600 s)**: [REPORT.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-31-materialization-production-shaped-x-shadow/REPORT.md#L62-L74) 기준 3개 시드(`20261005/06/07`)에서 Plate 23–37개, 물질 피복률 **73.1%–81.4%**, 최대 층수 `L` **23–35**, 페로몬 피복률 **90.1%–90.9%**, SurfaceField 피복률 **99.8%–99.95%**에 도달했다.

3. **물질 → 행동 되먹임**
   - [AntController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js#L310-L366), [L757-L777](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js#L757-L777): tick 시작 시 개미 중심 셀의 단일 정수 `L = layerCountByCell`만 읽어 `1 - exp(-L/4)` 곡선으로 속도(`m(L)`, 최대 -10%), 회전율 상한(`qA(L)`, `4.5 → 2.25 rad/s`), 동류 차간거리(`hD(L)`, `0.4 → 0.6 s`)를 조절한다. Plate 정체성·경계·물성·Nodule·다짐도는 읽지 않는다.
   - [2026-10-30-material-feedback-ad-production-candidate/REPORT.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-30-material-feedback-ad-production-candidate/REPORT.md#L37-L44): `20261005` 300–600 s 구간에서 물질 노출 ant-tick은 **88.84%**, 평균 `m(L)`은 `0.92183`(하한 `0.900`), blocked frames는 `+13.17%` 증가했다.

4. **시각과 물리 오디오**
   - [AntRenderer.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/renderers/AntRenderer.js#L222-L234): 기본 화면은 페로몬과 Nodule을 그리지 않으며, 물질 픽셀 알파는 `Math.min(21, 9 + depthCount * 1.25)`로 `L >= 10`에서 `21/255`(8.2% 회색)로 포화된다.
   - [SurfaceAudioBridge.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/SurfaceAudioBridge.js#L170-L227), [compileSurfaceTopology.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/compileSurfaceTopology.js#L37-L108), [surface-plate.worklet.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/static/worklets/surface-plate.worklet.js#L562-L735): Plate마다 별도의 `32×32` 4차 굽힘판 격자를 생성한다. 다른 Plate와 수평 연결은 0이며 동일 96-셀의 수직 인접 층만 `2.5e-5` 스프링으로 연결된다. 직접 타격은 최상층 노출 Plate로만 들어가고(`3 ms` 18-step half-sine, `75 ms` 국소 회복, `×50` 감쇠), 모든 Plate의 2개 포인트 픽업(`0.25`, `0.75`)과 Nodule 12모드를 단일 스테레오 합 `x/(1+|x|)`으로 출력한다.

---

### 2. 작품 의도와 실제 구현 사이의 핵심 불일치 (독립적 해석)

문서에 이미 기록된 한계(authored selector, 누적 포화, `L` 단일 스칼라 압축, 성숙기 실시간 붕괴)를 넘어, 코드·증거 대조에서 **세 가지 구조적 불일치**가 확인된다.

1. **'사전 미지정' 의도 vs 전역 거시 위상의 저술 및 포화 수렴**
   - [TrailPlateBirth.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/TrailPlateBirth.js#L332-L430)는 `sourceAnnulus → boundary` 연결 성분을 강제하며 골격의 약 71–73%를 탈락시킨다([2026-10-08-movement-material-morphology](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-08-movement-material-morphology/README.md#L89)). 따라서 방사형·경계지향 망 구조는 국소 물질 법칙의 창발이 아니라 선택기 규칙의 직접 산물이다.
   - 그 결과 600 s 안에 아레나 73–81%가 겹쳐 덮이고, `L`-피드백(`1 - exp(-L/4)`)과 기본 시각 알파(`L >= 10` 클램프)가 함께 포화된다. 성숙 후기(300–600 s)에는 공간적 대조 대신 전역적 둔화(속도 약 -8%, 회전율 상한 약 -45%)와 직진 통과 증가가 나타난다.

2. **'형성 역사 → 고유 물성 → 소리' 채널의 코드 내부 붕괴**
   - 기존 연구([2026-10-14-plate-erb-material-contribution](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-14-plate-erb-material-contribution/README.md#L5), [2026-10-13-plate-sonic-individuality](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-13-plate-sonic-individuality/README.md#L31))는 자연 Plate 물성 치환의 ERB 차이가 극소(`1 - cos = 0.0004`, RMS `±0.09 dB`)인 반면 타격 위치 차이는 `0.520`임을 보였다.
   - 그러나 코드 검사 결과 이 붕괴는 물리 솔버의 둔감함 때문이 아니라 **두 겹의 기술적 단절** 때문이다:
     - 첫째, [TrailPlateBirth.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/TrailPlateBirth.js#L398-L425)는 선택된 리본(`ribbonMask`)이 아니라 연결 성분 전체(`corridorMask = maskComponent(mask, source)`)의 화학·지지 평균을 계산한다. 아레나 대부분이 연결된 후에는 Plate마다 같은 전역 평균값(`meanChemical ≈ 0.525`)이 재사용된다.
     - 둘째, `density = clamp(1 + (meanSupport / 0.08) * 0.2, 1, 1.2)`([TrailPlateBirth.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/TrailPlateBirth.js#L290-L327))가 `0.08`에서 포화되어 100개 자연 Plate 전부의 `density`를 `1.2`로 고정했고, `stiffness`(`0.905–0.921`)와 `damping`(`0.352–0.358`)은 단일 스칼라 `meanChemical`의 1차원 아핀 함수(`damping = 0.4 * stiffness - 0.01`)로 1.8% 폭에 갇혔다.

3. **'세계 자체가 울림통' 원칙 vs 적층 악기 다발과 음향-계산 역전**
   - [world-model.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/world-model.md#L337-L343)는 "무관한 악기들의 더미가 아닌 하나의 세계"를 지향하지만, [compileSurfaceTopology.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/compileSurfaceTopology.js#L63-L69)는 탄생 Plate마다 독립 2D 격자를 누적한다. 인접한 비겹침 Plate 간 수평 파동 전달은 `0`이다.
   - 수직 결합(`2.5e-5`)은 `×50` 감쇠 대비 너무 약해 단일 타격 에너지가 깊이 1에서 `-36.5 dB`, 깊이 3+에서 `-75 dB` 이하로 감쇠하며([depth-propagation](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-06-sleep-blockers/2026-10-06T11-08-56-558Z/depth-propagation/README.md#L19-L25)), Nodule은 최하층 `column[0]`에만 `weight × 2.5e-5`로 붙어 표면 타격 시 결합 일이 사실상 0에 가깝다.
   - 반대로 sleep/wake 문턱(`1e-8` 힘, `1e-10` 에너지)은 매몰 노드 100%(30 Plate 기준 `9,806/9,806`)를 깨어 있게 만들어 실시간 오디오를 `audio/wall = 0.1304`로 붕괴시킨다([2026-10-06-runtime-recheck](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-06-runtime-recheck/README.md#L33-L52)). 즉 매몰 역사는 청각적으로는 거의 소멸하면서 CPU만 점유한다.

---

### 3. 기존 연구가 간과한 잠재 메커니즘과 가설 탐색 (독립적 해석 및 가설)

기존 연구는 주로 `TrailPlateBirth` 선택기 변형(interior-endpoint, max-D → X)이나 신규 상위 상태(vitality, social graph, acoustic climate) 필요성만 검토했다. 그러나 코드에는 **이미 생성·전송되지만 수신 측에서 버려지고 있는 다수의 물리·기하 변량**이 존재한다:

1. **사장된 접촉 경도(`hardness`)**: [SurfaceField.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/SurfaceField.js#L51)가 다짐도를 `hardness`로 계산하고 [SurfaceAudioBridge.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/SurfaceAudioBridge.js#L217)가 워클릿으로 전송하지만, `applyStrike()`([surface-plate.worklet.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/static/worklets/surface-plate.worklet.js#L911-L953))는 이를 전혀 읽지 않는다.
2. **사장된 두께·깊이(`thicknessMeters`, `totalDepthByCellMeters`)**: [MaterialStratigraphy.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/MaterialStratigraphy.js#L49), [L372](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/MaterialStratigraphy.js#L372)가 셀별 누적 두께를 계산해 스냅샷에 싣지만, 행동·오디오·렌더러 어느 쪽도 이를 소비하지 않는다.
3. **고정 3 ms 접촉 필터와 하위-격자 발자국**: `3 ms`(18 steps) half-sine 펄스는 `500 Hz` 영점과 `300 Hz` 이상 강한 감쇠를 만든다([2026-10-13-plate-sonic-individuality](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-13-plate-sonic-individuality/README.md#L101)). 또한 [SurfaceField.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/SurfaceField.js#L52-L53)의 `footprintRadius`(`0.009–0.014`)는 `32×32` 솔버 격자에서 `σ = 0.279–0.434` 셀(반 셀 미만)에 불과해 L2 정규화된 `integratedGaussian`에서 거의 상쇄된다.
4. **기각·보류 없는 대안 축**:
   - **가설 H-M (기존 물성·경도 채널 복원)**: 신규 상태나 솔버 재작성 없이 (a) `TrailPlateBirth`의 물성 평균 범위를 `corridorMask`에서 `candidate.mask`(리본)로 좁히고 `meanSupport / 0.08` 포화 클램프를 해제하며, (b) 이미 전달 중인 `p.hardness`로 접촉 펄스 폭(`3 ms → 1 ms`, 단위 임펄스 합 보존)을 변조하면, 동일한 행동·형성 궤적에서도 Plate 개체성과 접촉 국소 이력(다짐도)이 `300–1000 Hz` 스펙트럼 차이로 직접 전환된다.
   - **가설 H-W (단일 연속 불균질 세계 매질 통합)**: `N`개 독립 Plate 격자 스택 대신 `MaterialStratigraphy`의 `topLayer`·`totalDepthByCellMeters`·국소 물성을 하나의 `32×32`/`48×48` 연속 불균질 2D 매질(+ 최대 32 Nodule)로 컴파일해 수평 임피던스 경계 반사와 `O(1)` 실시간 성능을 동시에 확보한다.

---

### 4. 가장 유망한 가설에 대한 강력한 반례 구성

두 가설 중 최소 변경 실험 대상인 **H-M(기존 물성 클램프 해제 + `hardness → 펄스 폭` 연결)**과 구조적 대안인 **H-W(단일 세계 매질)** 모두에 대해 반례가 성립한다.

- **H-M에 대한 강력한 반례 (시간축 포화 반례)**:
  1. `SurfaceField`는 반감기가 `1800 s`(10분에 약 20.6%만 감쇠)이고 600 s 시점에 아레나 **99.8%–99.95%**를 덮는다([REPORT.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-31-materialization-production-shaped-x-shadow/REPORT.md#L74)). 따라서 `hardness`로 펄스 폭을 `3 ms → 1 ms`로 줄여도, `300–600 s` 이후에는 활성 경로 전체의 다짐도가 높아져 대부분 접촉이 `1 ms` 근처로 균일하게 밝아지는('단조로운 고주파화') 현상에 빠질 수 있다.
  2. [2026-10-14-base-born-causal-decomposition](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-14-base-born-causal-decomposition/README.md#L31-L32)에서 `3 ms → 1 ms` 단축은 단독 Plate RMS `+0.72…+4.82 dB`, 스펙트럼 중심 `+12.5…+49.4 Hz` 이동을 만들었으나, 20–30 Plate 동시 발음의 live dense mix([docs/ant/README.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/README.md#L77))에서 마스킹되지 않고 지각되는지는 미지수다.
  3. H-M은 솔버 노드 수(`9,806+`)를 줄이지 않으므로 실시간 `0.13×` 붕괴와 수평 Plate 단절을 해결하지 못한다.

- **H-W에 대한 강력한 반례 (수직 층서 소실·질량 불연속 반례)**:
  1. 단일 2D 격자로 평탄화하면 `age ≠ depth`와 "직접 타격은 노출 최상층만, 매몰층은 Z-결합으로 반응"이라는 [MaterialStratigraphy.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/MaterialStratigraphy.js)의 다층 공진 이력이 단일 셀 파라미터로 붕괴한다(동일 합산 두께라면 적층 순서 차이가 사라질 수 있음).
  2. 기존 `TrailPlateBirth`의 `1.8%` 물성 압축을 풀지 않으면 단일 격자 위에서도 공간적 계수 대비가 빈약하다.
  3. 진동 중인 셀의 강성·밀도를 Plate 탄생 순간 급변시키면 비물리적 클릭·에너지 주입이 발생한다.

---

### 5. 최소한의 변경으로 검증하는 실험 설계

반례를 고려한 뒤, **신규 메커니즘을 추가하지 않고** 기존 코드에 이미 있는 두 단절만 분리 검증하는 **무피드백 오프라인 shadow 실험**을 설계한다. (프로덕션 `src/`·`static/` 수정 없음, `6dc7338` 3시드 `20261005/06/07` 저장 입력 재사용, 한 번에 한 요인씩 독립 대조).

1. **실험 1 — `TrailPlateBirth` 물성 압축 해제 Shadow (`ribbonMask` + 비포화 `supportNorm`)**
   - **고정 요소**: 600 s 행동 궤적, `PheromoneField`, `SurfaceField`, 모든 Plate `mask`/`pickups`/`edges`/탄생 시각, `compileSurfaceTopology` 공식, `surface-plate.worklet.js` 3 ms/75 ms/×50.
   - **단일 처치**: Descriptor의 `meanChemical`·`meanSupport` 산출 영역만 `corridorMask` → `candidate.mask`로 바꾸고, `supportNorm` 정규화 상한만 `0.08` → `0.65`로 넓힌다. (추가 대조군으로 현재 프로덕션의 `corridorMask` + `/0.08` 사용).
   - **판정 기준 및 반증 조건**:
     - 먼저 `density`의 `[1.0, 1.2]` 분산과 `stiffness`·`damping`의 실효 분산 폭이 확대되는지 계측한다.
     - 이어 동일 타격 위치(`p25/p50/p75`)·동일 형상 고정 조건에서 30-band ERB-time `1 - cos`와 RMS 차이를 측정한다. 만약 이 수치가 기존 `0.0004` / `±0.09 dB` 수준에서 의미 있게 벗어나지 못한다면(예: 대부분 셀이 리본 내부에서도 여전히 `0.65` 부근으로 포화), **Plate 탄생 시점 물성 차등화 경로는 폐기하고 형상·접촉·매체 위상 차이에 집중해야 한다**는 반증 결론을 내린다.

2. **실험 2 — 기존 `p.hardness` → 접촉 펄스 폭(`18..6 steps`) Shadow**
   - **고정 요소**: 모든 Plate 형상·물성, 토폴로지, `FOOT_CONTACT` 시각·좌표·`strength`, 단위 임펄스 합 `Σ CONTACT_ENVELOPE = 1`.
   - **단일 처치**: 이미 전달되는 `p.hardness ∈ [0,1]`에 따라 half-sine 펄스 길이를 `N(h) = round(18 - 12 * h)`(`18` step = `3 ms` ↔ `6` step = `1 ms`)로만 선택한다.
   - **판정 기준 및 반증 조건**:
     - 초기(첫 탄생 직후 10 s)와 후기(500–510 s) 구간에서 `hardness` 분포와 `300–1000 Hz` ERB 대역 에너지 비율의 시간적·공간적 편차를 측정한다.
     - **시간축 반증**: 500–510 s 구간 `p10–p90`의 `N(h)`가 거의 모두 `6–8 steps`로 포화된다면(반례 적중), `1800 s` 반감기의 `SurfaceField`를 경도 입력으로 쓰는 한 지속적 시간 분화가 불가능함이 입증된다.

---

### 6. 추론 요약

- **검토한 주요 경쟁 가설과 각각의 근거**
  1. *H0 (현 상태 유지 및 기존 attribution/최적화만 수행)*: [2026-10-13-persistent-world-reassessment](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/2026-10-13-persistent-world-reassessment.md)는 행동→물질→행동 루프가 이미 닫혔다고 평가한다. 그러나 `TrailPlateBirth`의 `corridorMask` 평균·`/0.08` 클램프, `p.hardness` 무시, `9,806` 노드 실시간 붕괴는 기존 루프 내부의 미해결 단절이다.
  2. *H-B (행동 측 경계 기울기 `∇L` / `SurfaceField` 직접 되먹임)*: [SurfaceField.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/SurfaceField.js)가 행동에 미연결되어 있고 `L`이 포화되므로 유망해 보이나, A/D 도입만으로 blocked frames가 `+13.17%` 늘었고 경계 기울기는 인위적 벽 효과를 유발할 위험이 크며 음향 단절을 전혀 풀지 못한다.
  3. *H-M (기존 `ribbonMask`·`supportNorm` 압축 해제 + `p.hardness` 펄스 변조)*: 새 상태·규칙 없이 이미 계산·전송 중인 변량의 단절만 잇는 최소 가설이다. 단, `1800 s` 다짐도 포화와 `0.13×` 실시간 문제는 별도 제약으로 남는다.
  4. *H-W (단일 연속 불균질 세계 매질 + Nodule 결합)*: `world-model.md`의 '세계=울림통' 원칙과 `O(1)` 실시간성, 수평 경계 반사를 동시에 겨냥하지만 수직 다층 공진 소실과 물성 범위 빈곤이라는 선행 장벽이 있다.

- **핵심 판단을 도출한 논리적 연결**
  `AntController`의 `L` 피드백(`1 - exp(-L/4)`)과 `AntRenderer`의 알파(`min(21, ...)`)는 모두 `L ≈ 10` 이전에 포화되는 반면 실제 `6dc7338` 세계는 `600 s`에 `L = 23–35`, 피복률 `73–81%`에 도달한다. 동시에 `TrailPlateBirth`는 전역 성분 평균과 `0.08` 클램프로 물성을 1.8% 띠에 가두고, `SurfaceAudioBridge`는 `hardness`를 보내지만 `surface-plate.worklet.js`는 읽지 않으며, `compileSurfaceTopology`는 수직 `-36.5 to -93 dB` 감쇠에도 매몰 노드를 100% 깨워 `0.1304×` 실시간 실패를 일으킨다. 따라서 **세계는 '결과를 지정하지 않고 행동·물질·소리가 서로를 조건화하는 상태'가 아니라, 거시 형태는 선택기가 고정하고 미세 물성·경도·깊이 채널은 중간에서 잘린 채 계산 비용만 누적되는 상태**다.

- **검토 과정에서 기각하거나 수정한 해석과 그 이유**
  1. *"성숙한 오디오 실시간 붕괴는 단순 DSP 최적화 문제다" → 수정*: [2026-10-06-sleep-blockers](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-06-sleep-blockers/2026-10-06T11-08-56-558Z/README.md)와 [depth-propagation](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-06-sleep-blockers/2026-10-06T11-08-56-558Z/depth-propagation/README.md)을 대조한 결과, 매몰 층이 `-36.5 to -93 dB`로 거의 들리지 않으면서도 전 노드를 깨우고 수평 결합이 없는 **적층 독립 격자 아키텍처 자체**의 문제다.
  2. *"자연 Plate 물성이 소리에 거의 영향을 못 주는 것은 물리 법칙/×50 감쇠 탓이다" → 기각*: [TrailPlateBirth.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/TrailPlateBirth.js#L290-L425)의 `corridorMask` 전역 평균과 `meanSupport / 0.08` 클램프가 애초에 입력 변동을 `density = 1.2`, `stiffness ±0.008`로 제거했기 때문이다.
  3. *"기존 행동·물질·소리 외에 vitality나 acoustic climate를 빨리 추가해야 한다" → 기각*: 현재 연결된 `hardness`, `totalDepthByCellMeters`, `ribbonMask` 물성조차 작동하지 않는 상태에서 상위 피드백을 얹으면 진단과 원인을 더 혼탁하게 만든다.

- **자신의 최종 판단에 대한 가장 강력한 반론**
  작가와 [docs/ant/README.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/README.md#L118)는 첫 Plate 이전 침묵, 느린 변화, 축적과 포화 자체를 자동 실패로 보지 않으며, 단일 청취자 블라인드 테스트에서 고립 Plate p50 쌍은 **6/6** 구분되었다([2026-10-13-plate-sonic-individuality](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-13-plate-sonic-individuality/README.md#L3)). 만약 작품의 목표가 '느리게 쌓이는 단일 거시 궤적 위의 미세한 접촉 위치 음색 변화'에 가깝고, 장기 포화나 `density = 1.2` 수렴을 의도된 수렴 미학으로 수용한다면, 본 검토가 지적한 균질화·포화·물성 압축은 결함이 아니라 작가가 허용한 세계의 성격일 수 있다. (단, 웹 기본 매체에서의 `0.1304×` 실시간 오디오 붕괴는 이 반론으로도 정당화되지 않는다.)

- **현재 증거로 결정할 수 없는 문제**
  1. 현재 `G + A/D + outgoingFlow`(`6dc7338`) 환경에서의 실제 라이브 웹 Audio-On 실행 성능, 마스킹 비율, 8-Plate 이상 동시 발음 청취 구분 가능성.
  2. `corridorMask → ribbonMask` 및 `/0.08` 클램프 해제 시 실제로 의미 있는 청각적(`ERB` 및 청취) Plate 개체 차이가 나타나는지 여부.
  3. 600 s 이후 장기 실행(`> 30 min`)에서 `maxBirths = 256` 도달 여부, `outgoingFlow` 방향 고착 여부, `L` 전역 포화 하의 장기 경로 회전율.
  4. `Nodule`이 `maxNodules = 32` 상한과 최하층 결합을 벗어났을 때 전체 음향장에 기여할 잠재력.

- **어떤 추가 증거가 있다면 결론이 달라지는지**
  1. 현재 `6dc7338` 자연 20–30 Plate 웹 실행에서 Audio-On 실시간 유지(`audio/wall ≈ 1.0`)와 동시 발음 청취 구분이 실측된다면, '적층 아키텍처의 실시간·청각적 한계' 결론은 완화된다.
  2. 위 실험 1·2의 shadow 실행에서 `ribbonMask` 물성 분산과 `hardness → 펄스 폭`이 모두 300–600 s 동안 급속히 단일 값으로 포화되어 ERB 차이를 만들지 못함이 실증된다면, '사장된 기존 채널 연결' 대신 **감쇠·침식·경계 이질성 또는 선택기 자체를 다루는 신규 메커니즘(또는 H-W 연속 세계 매질)**이 필수라는 쪽으로 결론이 이동한다.

---

### 7. 실제 열람한 파일 목록 및 접근하지 못한 자료

**실제 열람한 파일**
- 규칙·문서: [AGENTS.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/AGENTS.md), `$USERPROFILE\.agents\skills\caveman\SKILL.md`, [docs/ant/README.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/README.md), [docs/ant/world-model.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/world-model.md), [docs/ant/2026-10-13-persistent-world-reassessment.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/2026-10-13-persistent-world-reassessment.md), [2026-11-02-generative-art-direction.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/daily/2026-11-02-generative-art-direction.md), [2026-10-31-materialization-production-shaped-x-shadow.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/daily/2026-10-31-materialization-production-shaped-x-shadow.md)
- 구현 소스: [AntController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntController.js), [AntAgent.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/AntAgent.js), [PheromoneField.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/PheromoneField.js), [SurfaceField.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/SurfaceField.js), [TrailPlateBirth.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/TrailPlateBirth.js), [MaterialStratigraphy.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/MaterialStratigraphy.js), [GaitController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/GaitController.js), [ColonyActivation.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/ColonyActivation.js), [LocalOccupancy.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/LocalOccupancy.js), [GasterDeposition.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/GasterDeposition.js), [BodyPoseController.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/agents/ant/BodyPoseController.js), [SurfaceAudioBridge.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/SurfaceAudioBridge.js), [compileSurfaceTopology.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/compileSurfaceTopology.js), [AntEnvironmentAudioBridge.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/AntEnvironmentAudioBridge.js), [AntAudioBridge.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/AntAudioBridge.js), [AudioEngine.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/audio/AudioEngine.js), [surface-plate.worklet.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/static/worklets/surface-plate.worklet.js), [plate.worklet.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/static/worklets/plate.worklet.js), [AntRenderer.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/renderers/AntRenderer.js), [main.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/main.js), [documentViews.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/demo/documentViews.js), [definitions.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/demo/definitions.js), [Lab.js](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/src/lib/lab/Lab.js)
- 실험 증거: [2026-10-25-g-production-adoption](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-25-g-production-adoption/README.md), [2026-10-30-material-feedback-ad-production-candidate](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-30-material-feedback-ad-production-candidate/REPORT.md), [2026-10-30-material-feedback-ad-production-adoption](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-30-material-feedback-ad-production-adoption/README.md), [2026-10-31-recruitment-heading-flow-vs-isotropic](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-31-recruitment-heading-flow-vs-isotropic/REPORT.md), [2026-10-31-recruitment-heading-flow-production-adoption](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-31-recruitment-heading-flow-production-adoption/README.md), [2026-10-31-materialization-production-shaped-x-shadow/README.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-31-materialization-production-shaped-x-shadow/README.md), [2026-10-31-materialization-production-shaped-x-shadow/REPORT.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-31-materialization-production-shaped-x-shadow/REPORT.md), [2026-10-08-movement-material-morphology](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-08-movement-material-morphology/README.md), [2026-10-08-interior-endpoint-shadow](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-08-interior-endpoint-shadow/README.md), [2026-10-11-retained-material-locomotion-ab-final](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-11-retained-material-locomotion-ab-final/README.md), [2026-10-12-material-causal-tail](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-12-material-causal-tail/README.md), [2026-10-13-natural-nodule-opportunity](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-13-natural-nodule-opportunity/README.md), [2026-10-13-plate-sonic-individuality](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-13-plate-sonic-individuality/README.md), [2026-10-14-plate-erb-material-contribution](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-14-plate-erb-material-contribution/README.md), [2026-10-14-plate-erb-position-identity](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-14-plate-erb-position-identity/README.md), [2026-10-14-plate-erb-z-coupling](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-14-plate-erb-z-coupling/README.md), [2026-10-14-base-born-natural-event-erb](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-14-base-born-natural-event-erb/README.md), [2026-10-14-base-born-causal-decomposition](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-14-base-born-causal-decomposition/README.md), [2026-10-15-plate-modal-participation](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-15-plate-modal-participation/README.md), [2026-10-06-runtime-recheck](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-06-runtime-recheck/README.md), [2026-10-06-sleep-blockers](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-06-sleep-blockers/2026-10-06T11-08-56-558Z/README.md), [depth-propagation](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/evidence/2026-10-06-sleep-blockers/2026-10-06T11-08-56-558Z/depth-propagation/README.md)

**접근하지 못한 자료**
- `docs/ant/archive/**`: 저장소 규칙에 의해 열람·검색·인용 전면 배제.
- `docs/ant/evidence/2026-10-30-material-information-axes/REPORT.md`: [docs/ant/README.md](https://github.com/oseconds/ant-2026/blob/6dc73380b1985102bc2fb50da8963a7de5a89c71/docs/ant/README.md#L214)에서 참조되나 본 커밋 체크아웃 내 해당 디렉터리 미존재.
- 원격 GitHub branch-only 링크(`8-Plate dense readout`, `2026-10-21 exhibition audio`, `wet-film`, `local-x-audio-reassessment`, `multiphysics-first-pass` 등): 외부 접근·타 브랜치 참조 금지 규칙에 의해 미열람.
- 오디오·영상 바이너리(`.wav`, `.webm`, `.png`) 및 `.gitignore` 처리된 `test-results/` 원본 대용량 스트림.
- 실행·수정 제한으로 인해 테스트 실행 및 시뮬레이션 재현 미수행.