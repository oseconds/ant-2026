import json
import os
import wave
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVIDENCE_DIR = os.path.join(ROOT, 'docs', 'ant', 'evidence', '2026-12-01-tectonic-crust-exploration')
DATA_DIR = os.path.join(EVIDENCE_DIR, 'data')
AUDIO_DIR = os.path.join(EVIDENCE_DIR, 'audio')
VIS_DIR = os.path.join(EVIDENCE_DIR, 'visual')
os.makedirs(VIS_DIR, exist_ok=True)


def read_wav_stereo(path):
    with wave.open(path, 'rb') as wf:
        sr = wf.getframerate()
        n = wf.getnframes()
        raw = wf.readframes(n)
    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    arr = arr.reshape(-1, 2)
    return sr, arr[:, 0], arr[:, 1]


def fig1_evolution(snapshots):
    pack = snapshots.get('tectonic-full-300s-s20261005', {})
    keys = ['t30s', 't90s', 't180s', 't300s']
    fig, axes = plt.subplots(4, 4, figsize=(14.5, 13.5), constrained_layout=True)
    row_specs = [
        ('mineral', 'Mineralization (0–0.8)', 'magma', 0.0, 0.8),
        ('damage', 'Fracture Damage (0–0.7)', 'inferno', 0.0, 0.7),
        ('strain', 'Elastic Strain (0–0.6)', 'viridis', 0.0, 0.6),
        ('pheromone80', 'Pheromone Trails + Ants', 'Blues', 0.0, 0.6)
    ]

    for col, k in enumerate(keys):
        snap = pack.get(k)
        if not snap:
            continue
        for row, (field_key, ylabel, cmap, vmin, vmax) in enumerate(row_specs):
            ax = axes[row, col]
            arr = np.array(snap[field_key], dtype=np.float32).reshape(80, 80)
            im = ax.imshow(arr, origin='upper', cmap=cmap, vmin=vmin, vmax=vmax, extent=[0, 1, 1, 0])
            if row == 0:
                st = snap['stats']
                ax.set_title(
                    f"t = {snap['timeSec']}s\nmin {st['mineralizedPct']:.1f}% | frac {st['fracturedPct']:.1f}% | quakes {st['totalQuakeSlips']}",
                    fontsize=9.5
                )
            if col == 0:
                ax.set_ylabel(ylabel, fontsize=9.5)
            if row == 3:
                xs = [a['x'] for a in snap['agents']]
                ys = [a['y'] for a in snap['agents']]
                ar = [a['arousal'] for a in snap['agents']]
                ax.scatter(xs, ys, c=ar, cmap='YlOrRd', vmin=0, vmax=1, s=22, edgecolors='black', linewidths=0.4)
            ax.set_xticks([])
            ax.set_yticks([])
            if col == 3:
                fig.colorbar(im, ax=ax, fraction=0.046, pad=0.03)

    fig.suptitle('ANT Tectonic (Seed 20261005, Fixed Scales): 30s -> 300s Crust, Fracture Scars, Strain, & Trail Turnover', fontsize=12.5, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '01-tectonic-evolution-300s.png'), dpi=160)
    plt.close(fig)


def fig2_ablation(exp):
    arms = ['tectonic-full', 'no-avalanche', 'deaf-ants', 'no-piezo']
    labels = ['Tectonic\nFull', 'No Avalanche\n(strain=0)', 'Deaf Ants\n(vib→ant=0)', 'No Piezo\n(desorp=0)']
    colors = ['#1f77b4', '#7f7f7f', '#2ca02c', '#ff7f0e']

    metrics = [
        ('mineralizedPct', 'Mineralized Area (%)', lambda r: r['final']['mineralizedPct']),
        ('fracturedPct', 'Fractured Area (%)', lambda r: r['final']['fracturedPct']),
        ('envCv', 'Audio Burstiness CV (60–180s)', lambda r: r['final']['audio']['envCv100ms_60_180s']),
        ('dynRange', 'Audio Dynamic Range P95/P10 (dB)', lambda r: r['final']['audio']['dynamicRangeP95P10Db']),
        ('arousalJumps', 'Acoustic Arousal Jumps (0–180s)', lambda r: r['final']['arousalTriggeredJumps']),
        ('turnover', 'Trail Spatial Overlap (Jaccard 120→180s)', lambda r: r['final']['turnover120_180']['jaccard']),
    ]

    fig, axes = plt.subplots(2, 3, figsize=(14, 8.2), constrained_layout=True)
    x = np.arange(len(arms))
    for ax, (_, title, getter) in zip(axes.flat, metrics):
        means = []
        pts_x = []
        pts_y = []
        for idx, arm in enumerate(arms):
            vals = [getter(r) for r in exp['runs'] if r['arm'] == arm]
            means.append(np.mean(vals) if vals else 0.0)
            for j, v in enumerate(vals):
                pts_x.append(idx + (j - 1) * 0.11)
                pts_y.append(v)
        ax.bar(x, means, color=colors, alpha=0.78, width=0.62, edgecolor='black', linewidth=0.6)
        ax.scatter(pts_x, pts_y, color='black', s=24, zorder=5)
        ax.set_xticks(x)
        ax.set_xticklabels(labels, fontsize=8.5)
        ax.set_title(title, fontsize=10, fontweight='bold')
        ax.grid(axis='y', alpha=0.28)

    fig.suptitle('Controlled Mechanism Ablations (3 Matched Seeds × 180s): Structural, Acoustic & Behavioral Separation', fontsize=12, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '02-ablation-causal-comparison.png'), dpi=160)
    plt.close(fig)


def fig3_counterexamples(snapshots, exp):
    cases = [
        ('tectonic-full-300s-s20261005', 't180s', 'Tectonic Full (Baseline)'),
        ('counter-supercritical-s20261005', 't180s', 'Supercritical Avalanche (T=1.15)'),
        ('counter-hyper-contagion-s20261005', 't180s', 'Hyper Contagion (vib=4.5, No Fatigue)'),
        ('counter-sterile-piezo-s20261005', 't180s', 'Sterile Piezo (Desorp=9.0)')
    ]
    row_specs = [
        ('mineral', 'Mineral (0–0.8)', 'magma', 0.0, 0.8),
        ('damage', 'Fracture Damage (0–0.7)', 'inferno', 0.0, 0.7),
        ('pheromone80', 'Pheromone & Ants', 'Blues', 0.0, 0.6)
    ]

    fig, axes = plt.subplots(3, 4, figsize=(14.8, 10.5), constrained_layout=True)
    for col, (run_key, tk, label) in enumerate(cases):
        snap = snapshots.get(run_key, {}).get(tk)
        if not snap:
            continue
        st = snap['stats']
        for row, (fk, ylabel, cmap, vmin, vmax) in enumerate(row_specs):
            ax = axes[row, col]
            arr = np.array(snap[fk], dtype=np.float32).reshape(80, 80)
            im = ax.imshow(arr, origin='upper', cmap=cmap, vmin=vmin, vmax=vmax, extent=[0, 1, 1, 0])
            if row == 0:
                ax.set_title(f"{label}\nmin {st['mineralizedPct']:.1f}% | frac {st['fracturedPct']:.1f}% | slips {st['totalQuakeSlips']}", fontsize=9)
            if col == 0:
                ax.set_ylabel(ylabel, fontsize=9.5)
            if row == 2:
                xs = [a['x'] for a in snap['agents']]
                ys = [a['y'] for a in snap['agents']]
                ax.scatter(xs, ys, c='crimson', s=18, edgecolors='black', linewidths=0.4)
            ax.set_xticks([])
            ax.set_yticks([])
            if col == 3:
                fig.colorbar(im, ax=ax, fraction=0.046, pad=0.03)

    fig.suptitle('Falsification & Counterexample Regimes at t=180s (Seed 20261005, Fixed Color Scales)', fontsize=12.5, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '03-counterexample-failure-maps.png'), dpi=160)
    plt.close(fig)


def fig4_envelopes_and_waveforms(exp):
    arms = [
        ('tectonic-full-s20261005', 'Tectonic Full (seed 20261005)', '#1f77b4'),
        ('no-avalanche-s20261005', 'No Avalanche (seed 20261005)', '#7f7f7f'),
        ('counter-supercritical-s20261005', 'Counterexample: Supercritical (T=1.15)', '#d62728'),
        ('counter-hyper-contagion-s20261005', 'Counterexample: Hyper Contagion', '#9467bd'),
    ]
    run_map = {r['name']: r for r in exp['runs']}

    fig, axes = plt.subplots(2, 1, figsize=(13.5, 7.6), constrained_layout=True)
    ax_env = axes[0]
    for key, label, col in arms:
        r = run_map.get(key)
        if not r or not r.get('envSeries100ms'):
            continue
        y = np.array(r['envSeries100ms'], dtype=np.float32)
        y_db = 20.0 * np.log10(np.maximum(y, 1e-6))
        t = np.arange(len(y)) * 0.1
        ax_env.plot(t, y_db, label=f"{label} (CV={r['final']['audio']['envCv100ms_60_180s']:.2f}, DR={r['final']['audio']['dynamicRangeP95P10Db']:.1f}dB)", color=col, linewidth=0.95, alpha=0.88)
    ax_env.set_title('100 ms Stereo RMS Envelope Across 0–180s (Fixed Log-dB Scale)', fontsize=10.5, fontweight='bold')
    ax_env.set_xlabel('Simulation Time (s)')
    ax_env.set_ylabel('RMS Level (dBFS)')
    ax_env.set_xlim(0, 180)
    ax_env.set_ylim(-58, 0)
    ax_env.legend(loc='upper left', fontsize=8.5)
    ax_env.grid(alpha=0.25)

    # Fixed-scale 165-180s waveform comparison from WAV
    ax_wav = axes[1]
    wav_pairs = [
        ('tectonic-full-s20261005-165-180s.wav', 'Tectonic Full 165–180s', '#1f77b4', 0.25),
        ('no-avalanche-s20261005-165-180s.wav', 'No Avalanche 165–180s', '#7f7f7f', -0.25)
    ]
    for fname, label, col, offset in wav_pairs:
        p = os.path.join(AUDIO_DIR, fname)
        if not os.path.exists(p):
            continue
        sr, L, _ = read_wav_stereo(p)
        step = max(1, len(L) // 18000)
        ys = L[::step] + offset
        ts = np.linspace(165, 180, len(ys))
        ax_wav.plot(ts, ys, label=label, color=col, linewidth=0.55)
    ax_wav.set_title('Late-Stage 48 kHz Waveform Snippet (165–180s, Offset ±0.25 for Clarity)', fontsize=10.5, fontweight='bold')
    ax_wav.set_xlabel('Simulation Time (s)')
    ax_wav.set_ylabel('Left Channel + Offset')
    ax_wav.set_xlim(165, 180)
    ax_wav.set_ylim(-0.55, 0.55)
    ax_wav.legend(loc='upper right', fontsize=8.5)
    ax_wav.grid(alpha=0.25)

    fig.savefig(os.path.join(VIS_DIR, '04-audio-waveform-envelope-180s.png'), dpi=160)
    plt.close(fig)


def psd_db(signal, sr):
    N = 4096
    hop = 2048
    win = np.hanning(N)
    acc = np.zeros(N // 2 + 1)
    count = 0
    for start in range(0, max(1, len(signal) - N + 1), hop):
        seg = signal[start:start + N]
        if len(seg) < N:
            break
        spec = np.fft.rfft(seg * win)
        acc += np.abs(spec) ** 2
        count += 1
    if count == 0:
        seg = np.pad(signal[:N], (0, max(0, N - len(signal))))
        acc = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))) ** 2
        count = 1
    acc = acc / (count * np.sum(win ** 2))
    freqs = np.fft.rfftfreq(N, d=1.0 / sr)
    db = 10.0 * np.log10(np.maximum(acc, 1e-14))
    return freqs, db


def fig5_spectra():
    fig, axes = plt.subplots(1, 2, figsize=(13.5, 5.2), constrained_layout=True)

    iso_files = [
        ('isolated-foot-low-mineral.wav', 'Footstrike: Bare / Low Mineral', '#7f7f7f'),
        ('isolated-foot-sintered.wav', 'Footstrike: Sintered Crust', '#1f77b4'),
        ('isolated-quake-dipole.wav', 'Quake Rupture: Shear Dipole', '#d62728'),
    ]
    for fname, label, col in iso_files:
        p = os.path.join(AUDIO_DIR, fname)
        if os.path.exists(p):
            sr, L, _ = read_wav_stereo(p)
            freqs, db = psd_db(L[:24000], sr)
            mask = (freqs >= 30) & (freqs <= 4500)
            axes[0].semilogx(freqs[mask], db[mask], label=label, color=col, linewidth=1.35)
    axes[0].set_title('Isolated Impulse Spectra (0–0.5s, Fixed Scale)', fontsize=10.5, fontweight='bold')
    axes[0].set_xlabel('Frequency (Hz)')
    axes[0].set_ylabel('PSD (dB)')
    axes[0].set_ylim(-115, -35)
    axes[0].legend(fontsize=8.5)
    axes[0].grid(True, which='both', alpha=0.25)

    live_files = [
        ('tectonic-full-s20261005-000-015s.wav', 'Tectonic Full 0–15s (Early)', '#aec7e8'),
        ('tectonic-full-s20261005-085-100s.wav', 'Tectonic Full 85–100s (Mid)', '#1f77b4'),
        ('tectonic-full-s20261005-165-180s.wav', 'Tectonic Full 165–180s (Fractured)', '#d62728'),
        ('no-avalanche-s20261005-165-180s.wav', 'No Avalanche 165–180s', '#2ca02c'),
    ]
    for fname, label, col in live_files:
        p = os.path.join(AUDIO_DIR, fname)
        if os.path.exists(p):
            sr, L, _ = read_wav_stereo(p)
            freqs, db = psd_db(L, sr)
            mask = (freqs >= 30) & (freqs <= 4500)
            axes[1].semilogx(freqs[mask], db[mask], label=label, color=col, linewidth=1.35)
    axes[1].set_title('Closed-Loop Colony Audio Evolution Spectra (Fixed Scale)', fontsize=10.5, fontweight='bold')
    axes[1].set_xlabel('Frequency (Hz)')
    axes[1].set_ylabel('PSD (dB)')
    axes[1].set_ylim(-105, -5)
    axes[1].legend(fontsize=8.5)
    axes[1].grid(True, which='both', alpha=0.25)

    fig.suptitle('TectonicSolver Velocity Readout Spectral Verification (48 kHz Renders)', fontsize=12, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '05-spectral-shift-verification.png'), dpi=160)
    plt.close(fig)


def main():
    with open(os.path.join(DATA_DIR, 'tectonic-experiments.json'), 'r', encoding='utf-8') as f:
        exp = json.load(f)
    with open(os.path.join(DATA_DIR, 'tectonic-snapshots.json'), 'r', encoding='utf-8') as f:
        snapshots = json.load(f)

    fig1_evolution(snapshots)
    fig2_ablation(exp)
    fig3_counterexamples(snapshots, exp)
    fig4_envelopes_and_waveforms(exp)
    fig5_spectra()
    print('Rendered 5 figures into', VIS_DIR)


if __name__ == '__main__':
    main()
