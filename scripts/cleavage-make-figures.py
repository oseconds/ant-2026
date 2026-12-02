import json
import os
import wave
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVIDENCE_DIR = os.path.join(ROOT, 'docs', 'ant', 'evidence', '2026-12-02-cleavage-shards-exploration')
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
    pack = snapshots.get('cleavage-full-300s-s20261005', {})
    keys = ['t30s', 't90s', 't180s', 't300s']
    fig, axes = plt.subplots(4, 4, figsize=(14.5, 13.5), constrained_layout=True)
    row_specs = [
        ('mineral', 'Mineralization (0–0.8)', 'magma', 0.0, 0.8),
        ('damage', 'Cleavage Tensor lMax (0–0.8)', 'inferno', 0.0, 0.8),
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
            im = ax.imshow(arr, origin='upper', cmap=cmap, vmin=vmin, vmax=vmax, extent=[0, 1, 1, 0], interpolation='nearest')
            if row == 0:
                st = snap['stats']
                ax.set_title(
                    f"t = {snap['timeSec']}s\nmin {st['mineralizedPct']:.1f}% | frac {st['fracturedPct']:.1f}% | slips {st['totalQuakeSlips']}",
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

    fig.suptitle('ANT Cleavage Shards (Pass 3 Open World, Seed 20261005, Fixed Scales): 30s -> 300s', fontsize=12.5, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '01-cleavage-evolution-300s.png'), dpi=160)
    plt.close(fig)


def fig2_boundary_and_cleavage_maps(snapshots):
    cases = [
        ('cleavage-full-300s-s20261005', 't300s', 'Pass 3 Open World (300s)\nCleavage Tensor On'),
        ('reflective-basin-300s-s20261005', 't300s', 'Reflective Wall Basin (300s)\nARENA_MARGIN Trap'),
        ('no-cleavage-cut-s20261005', 't180s', 'Open + No Cleavage Cut (180s)\nPass-2 Isotropic Erasure'),
        ('no-piezo-s20261005', 't180s', 'Open + No Piezo Desorp (180s)\nTrail Lock Baseline')
    ]
    row_specs = [
        ('mineral', 'Mineralization (0–0.8)', 'magma', 0.0, 0.8),
        ('damage', 'Cleavage / Damage (0–0.8)', 'inferno', 0.0, 0.8),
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
            im = ax.imshow(arr, origin='upper', cmap=cmap, vmin=vmin, vmax=vmax, extent=[0, 1, 1, 0], interpolation='nearest')
            if row == 0:
                ax.set_title(f"{label}\nmin {st['mineralizedPct']:.1f}% | frac {st['fracturedPct']:.1f}% | slips {st['totalQuakeSlips']}", fontsize=8.8)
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

    fig.suptitle('Boundary vs Cleavage vs Desorption Structural Comparisons (Seed 20261005, Fixed Scales)', fontsize=12.5, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '02-boundary-and-cleavage-maps.png'), dpi=160)
    plt.close(fig)


def fig3_ablations(exp):
    arms = ['cleavage-full', 'no-cleavage-cut', 'no-propagation', 'no-strain', 'reflective-basin', 'no-scar-guidance', 'no-piezo']
    labels = ['Cleavage\nFull', 'No Cut\n(Isotropic)', 'No Prop\n(strain=1)', 'No Strain\n(strain=0)', 'Reflective\nBasin', 'No Scar\nGuidance', 'No Piezo\n(desorp=0)']
    colors = ['#1f77b4', '#9467bd', '#17becf', '#7f7f7f', '#d62728', '#8c564b', '#ff7f0e']

    metrics = [
        ('mineral', 'Mineralized Area (%)', lambda r: r['final']['mineralizedPct']),
        ('fractured', 'Fractured Seam Area (%)', lambda r: r['final']['fracturedPct']),
        ('jaccard', 'Trail Overlap Jaccard (120→180s)', lambda r: r['final']['turnover120_180']['jaccard']),
        ('newCol', 'Newly Colonized Area 120→180s (%)', lambda r: r['final']['turnover120_180']['newlyColonizedPct']),
        ('coherence', 'Trail Top-10% Coherence Share', lambda r: r['final']['turnover120_180']['topDecileShareEnd']),
        ('centroid', 'Footstep Audio Centroid (150–180s Hz)', lambda r: r['final']['audio']['centroidHz_last30s']),
    ]

    fig, axes = plt.subplots(2, 3, figsize=(15.2, 8.6), constrained_layout=True)
    x = np.arange(len(arms))
    for ax, (_, title, getter) in zip(axes.flat, metrics):
        means = []
        pts_x, pts_y = [], []
        for idx, arm in enumerate(arms):
            vals = [getter(r) for r in exp['runs'] if r['arm'] == arm]
            means.append(np.mean(vals) if vals else 0.0)
            for j, v in enumerate(vals):
                pts_x.append(idx + (j - 1) * 0.11)
                pts_y.append(v)
        ax.bar(x, means, color=colors, alpha=0.80, width=0.64, edgecolor='black', linewidth=0.55)
        ax.scatter(pts_x, pts_y, color='black', s=20, zorder=5)
        ax.set_xticks(x)
        ax.set_xticklabels(labels, fontsize=7.6)
        ax.set_title(title, fontsize=9.8, fontweight='bold')
        ax.grid(axis='y', alpha=0.28)

    fig.suptitle('Pass 3 Clean Causal Ablations (3 Matched Seeds × 180s, Propagation vs Strain Separated)', fontsize=12, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '03-causal-ablations-3seeds.png'), dpi=160)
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


def fig4_spectra():
    fig, axes = plt.subplots(1, 2, figsize=(14.0, 5.4), constrained_layout=True)

    probe_specs = [
        ('probe-virgin-low-mineral.wav', 0, 'Virgin Sand (L)', '#7f7f7f', '-'),
        ('probe-uncut-sintered.wav', 0, 'Uncut Sintered Slab (L)', '#1f77b4', '-'),
        ('probe-pass2-isotropic-mush.wav', 0, 'Pass 2 Isotropic Damage (L)', '#9467bd', '--'),
        ('probe-cleaved-shard.wav', 0, 'Pass 3 Cleaved 14×14 Shard (L)', '#d62728', '-'),
        ('probe-crack-wall-stereo.wav', 1, 'Across Mid-Wall Shadow (R)', '#ff7f0e', ':'),
    ]
    for fname, ch, label, col, ls in probe_specs:
        p = os.path.join(AUDIO_DIR, fname)
        if os.path.exists(p):
            sr, L, R = read_wav_stereo(p)
            sig = L if ch == 0 else R
            freqs, db = psd_db(sig[:24000], sr)
            mask = (freqs >= 40) & (freqs <= 4500)
            axes[0].semilogx(freqs[mask], db[mask], label=label, color=col, linestyle=ls, linewidth=1.45)
    axes[0].set_title('Identical Fixed Foot-Impulse Probes (No Quake Chirps, Fixed Scale)', fontsize=10, fontweight='bold')
    axes[0].set_xlabel('Frequency (Hz)')
    axes[0].set_ylabel('PSD (dB)')
    axes[0].set_ylim(-118, -32)
    axes[0].legend(fontsize=8.2)
    axes[0].grid(True, which='both', alpha=0.25)

    live_specs = [
        ('cleavage-full-300s-s20261005-000-015s.wav', 'Open Cleavage 0–15s (Footsteps Only)', '#aec7e8', '-'),
        ('cleavage-full-300s-s20261005-085-100s.wav', 'Open Cleavage 85–100s (Footsteps Only)', '#1f77b4', '-'),
        ('cleavage-full-300s-s20261005-165-180s.wav', 'Open Cleavage 165–180s (Footsteps Only)', '#2ca02c', '-'),
        ('cleavage-full-300s-s20261005-285-300s.wav', 'Open Cleavage 285–300s (Footsteps Only)', '#d62728', '-'),
        ('no-cleavage-cut-s20261005-165-180s.wav', 'No Cleavage Cut 165–180s (Isotropic)', '#9467bd', '--'),
        ('with-quake-audio-s20261005-165-180s.wav', 'With Quake Dipoles 165–180s', '#ff7f0e', ':'),
    ]
    for fname, label, col, ls in live_specs:
        p = os.path.join(AUDIO_DIR, fname)
        if os.path.exists(p):
            sr, L, _ = read_wav_stereo(p)
            freqs, db = psd_db(L, sr)
            mask = (freqs >= 40) & (freqs <= 4500)
            axes[1].semilogx(freqs[mask], db[mask], label=label, color=col, linestyle=ls, linewidth=1.35)
    axes[1].set_title('Closed-Loop Colony Audio Evolution (48 kHz Renders, Fixed Scale)', fontsize=10, fontweight='bold')
    axes[1].set_xlabel('Frequency (Hz)')
    axes[1].set_ylabel('PSD (dB)')
    axes[1].set_ylim(-108, -10)
    axes[1].legend(fontsize=8.0)
    axes[1].grid(True, which='both', alpha=0.25)

    fig.suptitle('Substrate History Separation Under Identical Impulses & Pure-Footstep Colony Evolution', fontsize=12, fontweight='bold')
    fig.savefig(os.path.join(VIS_DIR, '04-fixed-impulse-probes-and-spectra.png'), dpi=160)
    plt.close(fig)


def fig5_quiet_hold(exp):
    run_map = {r['name']: r for r in exp['runs']}
    fig, axes = plt.subplots(2, 1, figsize=(13.5, 7.6), constrained_layout=True)

    env_specs = [
        ('cleavage-full-300s-s20261005', 'Cleavage Full 0–300s (Footsteps Only)', '#1f77b4'),
        ('post-240s-quiet-hold-s20261005', 'Ant Cutout @ 240s -> 300s Quiet Hold', '#d62728'),
        ('no-strain-s20261005', 'No Strain Control (0–180s)', '#7f7f7f'),
    ]
    ax0 = axes[0]
    for k, label, col in env_specs:
        r = run_map.get(k)
        if not r or not r.get('envSeries100ms'):
            continue
        y = np.array(r['envSeries100ms'], dtype=np.float32)
        y_db = 20.0 * np.log10(np.maximum(y, 1e-8))
        t = np.arange(len(y)) * 0.1
        ax0.plot(t, y_db, label=label, color=col, linewidth=1.0, alpha=0.9)
    ax0.axvline(240.0, color='#d62728', linestyle='--', linewidth=1.1, label='Walking Input Cut (t=240s)')
    ax0.set_title('100 ms Stereo RMS Envelope (Fixed Log-dB Scale)', fontsize=10.5, fontweight='bold')
    ax0.set_xlabel('Simulation Time (s)')
    ax0.set_ylabel('RMS Level (dBFS)')
    ax0.set_xlim(0, 300)
    ax0.set_ylim(-100, -5)
    ax0.legend(loc='upper left', fontsize=8.5)
    ax0.grid(alpha=0.25)

    qh = run_map.get('post-240s-quiet-hold-s20261005', {}).get('quietHoldTimeline') or []
    ax1 = axes[1]
    if qh:
        ts = [row['tSec'] for row in qh]
        dbs = [row['window1sRmsDb'] for row in qh]
        strains = [row['maxStrain'] for row in qh]
        quakes = [row['totalQuakeSlips'] - qh[0]['totalQuakeSlips'] for row in qh]
        ax1.plot(ts, dbs, color='#d62728', linewidth=1.5, label='1s Audio RMS (dBFS)')
        ax1.set_xlabel('Simulation Time After Walking Cutout (s)')
        ax1.set_ylabel('Audio RMS (dBFS)', color='#d62728')
        ax1.set_ylim(-140, -10)
        ax1.grid(alpha=0.25)
        ax1r = ax1.twinx()
        ax1r.plot(ts, strains, color='#2ca02c', linewidth=1.3, linestyle='--', label='Max Residual Strain')
        ax1r.plot(ts, quakes, color='#1f77b4', linewidth=1.3, linestyle=':', label=f'Post-Cutout Quakes (total {quakes[-1]})')
        ax1r.set_ylabel('Max Strain / Cumulative Post-Cutout Quakes', color='#1f77b4')
        ax1.set_title('Post-Cutout Passive Ringdown & Residual Strain Relaxation (240s -> 300s)', fontsize=10.5, fontweight='bold')
        lines1, labels1 = ax1.get_legend_handles_labels()
        lines2, labels2 = ax1r.get_legend_handles_labels()
        ax1.legend(lines1 + lines2, labels1 + labels2, loc='upper right', fontsize=8.3)

    fig.savefig(os.path.join(VIS_DIR, '05-quiet-hold-and-envelopes.png'), dpi=160)
    plt.close(fig)


def main():
    with open(os.path.join(DATA_DIR, 'cleavage-experiments.json'), 'r', encoding='utf-8') as f:
        exp = json.load(f)
    with open(os.path.join(DATA_DIR, 'cleavage-snapshots.json'), 'r', encoding='utf-8') as f:
        snapshots = json.load(f)

    fig1_evolution(snapshots)
    fig2_boundary_and_cleavage_maps(snapshots)
    fig3_ablations(exp)
    fig4_spectra()
    fig5_quiet_hold(exp)
    print('Rendered 5 figures into', VIS_DIR)


if __name__ == '__main__':
    main()
