import { StringRenderer, PlateRenderer, SphereRenderer, AntRenderer, AcousticCrustRenderer, TectonicRenderer, SPHERE_MATERIALS } from '../lib/index.js';

const percent = (value) => `${Math.round(value * 100)}%`;
const strength = { path: 'excitation.strength', label: '타격 강도', min: 0, max: 1, step: .01, format: percent };
const damping = { path: 'damping', label: '감쇠', min: 0, max: 1, step: .01, format: percent };
const quality = { path: 'quality', label: '계산 해상도', options: [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']] };

/** UI metadata is independent of the simulation registry and can be replaced in Svelte. */
export const demoDefinitions = {
  string: {
    label: 'String', title: 'Karplus–Strong 현 시뮬레이션', Renderer: StringRenderer,
    description: '짧은 잡음을 순환 지연선에 넣어 현의 울림을 만듭니다. 소리를 듣고, 지연 버퍼를 한 샘플씩 진행하며 되먹임을 살펴보세요.',
    hint: '그림을 클릭해 현을 튕기세요. 그림에 포커스가 있을 때 Space 또는 Enter로도 연주할 수 있습니다.',
    controls: [
      { path: 'physical.frequency', label: '주파수', type: 'number', min: 55, max: 880, step: 1, format: (v) => `${v.toFixed(0)} Hz`, help: '55–880 Hz. 버퍼 길이가 달라지므로 실제 음높이는 아래 예상 값과 조금 다를 수 있습니다.' },
      { path: 'feedback', label: '피드백', min: .9, max: .99996, step: .00001, format: (v) => v.toFixed(5), help: '1에 가까울수록 울림이 오래 유지됩니다.' },
      strength,
      { path: 'duration', label: '재생 길이', min: .5, max: 8, step: .1, format: (v) => `${v.toFixed(1)} s` },
      { path: 'pattern.tempo', label: '패턴 템포', min: 60, max: 180, step: 1, format: (v) => `${v} BPM` }
    ]
  },
  plate: {
    label: 'Plate', title: '원형 판 · 2D 물리 모델', Renderer: PlateRenderer,
    description: '원형 격자의 진동을 AudioWorklet에서 계산합니다. 원하는 곳을 두드리면 위치에 따른 울림과 변위를 확인할 수 있습니다.',
    hint: '원 안을 클릭하거나 드래그해 타격하세요. 그림에 포커스가 있을 때 Q W E / A S D / Z X C로 위치를 선택하고, Space 또는 Enter로 중앙을 두드릴 수 있습니다.',
    controls: [
      { path: 'physical.stiffness', label: '강성', min: .65, max: 1.15, step: .01, format: (v) => v.toFixed(2) },
      damping, strength, quality
    ]
  },
  sphere: {
    label: 'Sphere', title: '3D 구체 물리 모델', Renderer: SphereRenderer,
    description: '구를 드래그해 회전하고 표면을 눌러 타격하세요. 회전된 표면 좌표를 3D 타격 위치로 변환하여 모달 합성으로 소리를 만듭니다.',
    hint: '드래그하면 회전하고, 클릭 또는 탭하면 타격합니다. 그림에 포커스가 있을 때 Space 또는 Enter로 중앙을 타격할 수 있습니다.',
    controls: [
      { path: 'physical.material', label: '재질', options: Object.entries(SPHERE_MATERIALS).map(([id, material]) => [id, material.name]) },
      { path: 'physical.diameter', label: '지름', min: .25, max: 5, step: .25, format: (v) => `${v.toFixed(2)} m` },
      damping, strength, quality
    ]
  },
  ant: {
    label: 'ANT', title: 'ANT', Renderer: AntRenderer,
    description: '',
    hint: '동등한 개미는 검은 점, 공유 페로몬 흔적은 옅은 회색 선으로 표시합니다.',
    canvasDescription: '동등한 개미는 검은 점, 모두가 남긴 페로몬 흔적은 옅은 회색 선으로 표시합니다.',
    audio: false,
    interaction: false, // This visual experiment has no physical-model pointer adapter.
    update: (controller, time) => controller.update(time),
    controls: []
  },
  antCrust: {
    label: 'ANT Crust', title: 'ANT · Acoustic Crust (Research)', Renderer: AcousticCrustRenderer,
    description: '연속적인 이방성 광물화·파쇄 지각과 48×48 단일 공진 세계, pre-master 음향 기후 피드백을 결합한 실험 모델입니다.',
    hint: '개미의 보행 방향과 페로몬 결합으로 지각이 경화되고, 교차 전단과 진동이 미세 균열과 음향 기후를 만듭니다.',
    canvasDescription: '어두운 색은 축적·소결된 지각, 청록 물결은 물리 진동 기반 음향 기후를 나타냅니다.',
    audio: false,
    interaction: false,
    update: (controller, time) => controller.update(time),
    controls: [
      { path: 'crust.climateToAntGain', label: 'Acoustic Climate → Ant', min: -1, max: 1, step: 0.1, format: (v) => v.toFixed(1), help: '양수: 진동에 따른 탐색·지연 증가 / 음수: 진동 교란·이탈 가속 / 0: 개방 루프' },
      { path: 'crust.climateToCrustGain', label: 'Acoustic Climate → Crust', min: 0, max: 2, step: 0.1, format: (v) => v.toFixed(1), help: '강한 진동의 미세 피로 및 약한 진동의 주변 소결' },
      { path: 'crust.fatigueGain', label: 'Cross-Shear Fatigue', min: 0, max: 3, step: 0.1, format: (v) => v.toFixed(1) }
    ]
  },
  antTectonic: {
    label: 'ANT Tectonic', title: 'ANT · Piezo-Tectonic World (Pass 2)', Renderer: TectonicRenderer,
    description: '반사형 순환 분지 위의 스틱-슬립 지진 연쇄, 진동 전염 각성, 압전 페로몬 탈착, 속도 미분 음향 출력(40×40@9kHz)을 결합한 자유 탐구 모델입니다.',
    hint: '발걸음이 전단 응력을 축적해 연쇄 미소지진(쌍극자 균열음)을 일으키고, 강한 진동은 기존 페로몬 경로를 지워 군집을 새 영역으로 이동시킵니다.',
    canvasDescription: '어두운 광물 지각 위에 보라색 변형 응력, 주황빛 단층 균열, 금빛 지진 섬광과 청록 진동장이 표시됩니다.',
    audio: false,
    interaction: false,
    update: (controller, time) => controller.update(time),
    controls: [
      { path: 'tectonic.avalancheTransfer', label: 'Avalanche Transfer', min: 0, max: 1.3, step: 0.05, format: (v) => v.toFixed(2), help: '인접 셀로의 응력 재분배 비율 (<1 안정 연쇄, >1 초임계 파쇄 폭주)' },
      { path: 'tectonic.vibToAntGain', label: 'Vibration → Ant Contagion', min: 0, max: 4.5, step: 0.1, format: (v) => v.toFixed(1), help: '고주파 지각 진동에 의한 개미 각성 및 가속 전염 (0이면 음향-행동 차단)' },
      { path: 'tectonic.piezoDesorptionGain', label: 'Piezo Trail Desorption', min: 0, max: 9.0, step: 0.2, format: (v) => v.toFixed(1), help: '지속 진동에 의한 화학 경로 탈착률 (0이면 경로 고착·과잉 파쇄)' }
    ]
  }
};

export const readPath = (object, path) => path.split('.').reduce((value, key) => value?.[key], object);
export const patchPath = (path, value) => path.split('.').reverse().reduce((result, key) => ({ [key]: result }), value);
