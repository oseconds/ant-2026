import json
import os
import struct
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / 'docs/ant/evidence/2026-12-01-acoustic-crust-exploration'
DATA_DIR = EVIDENCE / 'data'
AUDIO_DIR = EVIDENCE / 'audio'
VISUAL_DIR = EVIDENCE / 'visual'
VISUAL_DIR.mkdir(parents=True, exist_ok=True)


def load_wav_f32(path):
    with open(path, 'rb') as f:
        data = f.read()
    rate = struct.unpack('<I', data[24:28])[0]
    samples = np.frombuffer(data[44:], dtype=np.float32).reshape(-1, 2)
    return rate, samples[:, 0], samples[:, 1]


def render_crust_rgb(snap):
    w = snap['width']
    m = np.array(snap['compaction'], dtype=np.float32).reshape(w, w)
    c = np.array(snap['mineral'], dtype=np.float32).reshape(w, w)
    q = np.array(snap['quench'], dtype=np.float32).reshape(w, w)
    d = np.array(snap['damage'], dtype=np.float32).reshape(w, w)

    bg = np.array([249.0, 247.0, 242.0])
    annealed = np.array([76.0, 66.0, 56.0])
    quenched = np.array([38.0, 92.0, 128.0])
    fracture = np.array([220.0, 110.0, 52.0])

    col = annealed[None, None, :] * (1 - q[:, :, None]) + quenched[None, None, :] * q[:, :, None]
    fblend = np.clip(d * 1.45, 0, 1) * np.clip(c * 2.2, 0, 1)
    col = col * (1 - fblend[:, :, None]) + fracture[None, None, :] * fblend[:, :, None]
    alpha = np.clip((m * 32 + c * 195 + fblend * 35) / 255.0, 0, 0.94)
    rgb = bg[None, None, :] * (1 - alpha[:, :, None]) + col * alpha[:, :, None]
    return np.clip(rgb / 255.0, 0, 1)


def plot_fig1_evolution():
    times = [60, 120, 300, 600]
    fig, axes = plt.subplots(1, 4, figsize=(16, 4.3), dpi=150)
    for ax, sec in zip(axes, times):
        p = DATA_DIR / f'full-aniso-20261005-{sec}s.json'
        if not p.exists():
            continue
        snap = json.loads(p.read_text(encoding='utf-8'))
        rgb = render_crust_rgb(snap)
        ax.imshow(rgb, origin='upper', extent=[0, 1, 1, 0])
        xs = [a['x'] for a in snap['agents']]
        ys = [a['y'] for a in snap['agents']]
        ax.scatter(xs, ys, s=14, c='#111111', zorder=3)
        st = snap['stats']
        ax.set_title(
            f"{sec} s | crust {st['mineralizedPct']}%\n"
            f"frac {st['fracturedPct']}% | aniso {st['meanAnisotropyOnMineral']:.2f}",
            fontsize=10
        )
        ax.set_xticks([])
        ax.set_yticks([])
    fig.suptitle('ANT Acoustic Crust Evolution (Seed 20261005 · Umber=Annealed, Slate=Quenched, Orange=Micro-fracture)', fontsize=11, y=0.98)
    fig.tight_layout(rect=[0, 0, 1, 0.91])
    fig.savefig(VISUAL_DIR / 'fig1-crust-evolution-60-600s.png', dpi=150)
    plt.close(fig)


def plot_fig2_fatigue():
    cases = [
        ('no-fatigue-counterexample-20261005-600s.json', 'No Fatigue (gain=0.0)\nUninterrupted Slab'),
        ('full-aniso-20261005-600s.json', 'Nominal Fatigue (gain=1.0)\nCross-Shear Faulting'),
        ('over-fatigue-counterexample-20261005-600s.json', 'Over-Fatigue (gain=4.5)\nHigh Fracture Erosion')
    ]
    fig, axes = plt.subplots(1, 3, figsize=(13, 4.6), dpi=150)
    for ax, (fname, title) in zip(axes, cases):
        p = DATA_DIR / fname
        if not p.exists():
            continue
        snap = json.loads(p.read_text(encoding='utf-8'))
        rgb = render_crust_rgb(snap)
        ax.imshow(rgb, origin='upper', extent=[0, 1, 1, 0])
        st = snap['stats']
        ax.set_title(
            f"{title}\n"
            f"crust {st['mineralizedPct']}% | frac {st['fracturedPct']}% | maxD {st['maxDamage']:.2f}",
            fontsize=9.5
        )
        ax.set_xticks([])
        ax.set_yticks([])
    fig.suptitle('Cross-Shear Fatigue Counterexamples vs Nominal (Seed 20261005, 600 s)', fontsize=11, y=0.98)
    fig.tight_layout(rect=[0, 0, 1, 0.91])
    fig.savefig(VISUAL_DIR / 'fig2-fatigue-counterexamples-600s.png', dpi=150)
    plt.close(fig)


def plot_fig3_acoustics():
    probes = [
        ('probe-20261005-300s-loose.wav', 'Loose Sand', '#b08968'),
        ('probe-20261005-300s-annealed.wav', 'Annealed Crust', '#5c4d42'),
        ('probe-20261005-300s-highQuench.wav', 'Quenched Crust', '#1d6fa3'),
        ('probe-20261005-300s-fractured.wav', 'Fractured Junction', '#d95f02'),
    ]
    fig, (ax_wave, ax_spec, ax_live) = plt.subplots(1, 3, figsize=(15.5, 4.4), dpi=150)

    for fname, label, color in probes:
        p = AUDIO_DIR / fname
        if not p.exists():
            continue
        rate, L, R = load_wav_f32(p)
        mono = 0.5 * (L + R)
        # Fixed-scale envelope (5 ms RMS windows over 0..450 ms)
        win = int(0.005 * rate)
        hop = int(0.002 * rate)
        n_win = max(1, (min(len(mono), int(0.45 * rate)) - win) // hop)
        ts = []
        dbs = []
        for w in range(n_win):
            seg = mono[w * hop : w * hop + win]
            rms = np.sqrt(np.mean(seg * seg) + 1e-18)
            ts.append((w * hop) / rate * 1000.0)
            dbs.append(20 * np.log10(rms + 1e-9))
        ax_wave.plot(ts, dbs, label=label, color=color, linewidth=1.6)

        # Fixed-scale FFT magnitude (first 250 ms)
        seg = mono[:min(len(mono), int(0.25 * rate))]
        hann = np.hanning(len(seg))
        spec = np.abs(np.fft.rfft(seg * hann))
        freqs = np.fft.rfftfreq(len(seg), 1.0 / rate)
        mask = (freqs >= 30) & (freqs <= 2600)
        # Smooth mildly for readability
        spec_db = 20 * np.log10(spec[mask] + 1e-7)
        kernel = np.ones(5) / 5.0
        spec_smooth = np.convolve(spec_db, kernel, mode='same')
        ax_spec.plot(freqs[mask], spec_smooth, label=label, color=color, linewidth=1.4)

    ax_wave.set_title('Isolated Strike Decay Envelope (0–450 ms, Fixed Scale)')
    ax_wave.set_xlabel('Time (ms)')
    ax_wave.set_ylabel('RMS Level (dBFS)')
    ax_wave.set_ylim(-140, -30)
    ax_wave.grid(alpha=0.25)
    ax_wave.legend(fontsize=8)

    ax_spec.set_title('Isolated Strike Spectrum (30–2600 Hz, Fixed Scale)')
    ax_spec.set_xlabel('Frequency (Hz)')
    ax_spec.set_ylabel('Magnitude (dB)')
    ax_spec.set_ylim(-95, 5)
    ax_spec.grid(alpha=0.25)
    ax_spec.legend(fontsize=8)

    live_files = [
        ('live-aniso-20261005-000-015s.wav', 'Opening 0–15 s', '#7570b3'),
        ('live-aniso-20261005-285-300s.wav', 'Mature 285–300 s', '#1b9e77'),
        ('live-aniso-20261005-585-600s.wav', 'Late 585–600 s', '#e7298a'),
    ]
    for fname, label, color in live_files:
        p = AUDIO_DIR / fname
        if not p.exists():
            continue
        rate, L, R = load_wav_f32(p)
        mono = 0.5 * (L + R)
        # Average 12 overlapping 4096-sample frames across 15s
        nfft = 4096
        hop = max(1, (len(mono) - nfft) // 16)
        hann = np.hanning(nfft)
        power = np.zeros(nfft // 2 + 1)
        count = 0
        for s in range(0, len(mono) - nfft + 1, hop):
            sp = np.abs(np.fft.rfft(mono[s:s + nfft] * hann))
            power += sp * sp
            count += 1
        power /= max(1, count)
        freqs = np.fft.rfftfreq(nfft, 1.0 / rate)
        mask = (freqs >= 30) & (freqs <= 2600)
        ax_live.plot(freqs[mask], 10 * np.log10(power[mask] + 1e-14), label=label, color=color, linewidth=1.3)

    ax_live.set_title('Live Multi-Ant World Spectrum Evolution (Fixed Scale)')
    ax_live.set_xlabel('Frequency (Hz)')
    ax_live.set_ylabel('Power (dB)')
    ax_live.set_ylim(-85, 5)
    ax_live.grid(alpha=0.25)
    ax_live.legend(fontsize=8)

    fig.tight_layout()
    fig.savefig(VISUAL_DIR / 'fig3-acoustic-probes-and-live-spectra.png', dpi=150)
    plt.close(fig)


def plot_fig4_climate():
    p = EVIDENCE / 'stage2-climate-ablation.json'
    if not p.exists():
        return
    data = json.loads(p.read_text(encoding='utf-8'))
    runs = data['runs']
    arms_order = [
        'open-loop-control',
        'climate-caution-pos0.8',
        'climate-agitation-neg0.8',
        'climate-to-crust-pos1.5',
        'counterexample-over-caution-pos3.5',
        'counterexample-over-agitation-neg3.5'
    ]
    labels = ['Open Loop\n(0.0)', 'Caution\n(+0.8)', 'Agitation\n(-0.8)', 'To Crust\n(+1.5)', 'Over-Caution\n(+3.5)', 'Over-Agitation\n(-3.5)']
    fig, axes = plt.subplots(1, 3, figsize=(15, 4.3), dpi=150)

    def means_for(getter):
        vals = []
        for arm in arms_order:
            sub = [getter(r) for r in runs if r['armName'] == arm]
            vals.append(np.mean(sub) if sub else 0)
        return vals

    x = np.arange(len(arms_order))
    axes[0].bar(x, means_for(lambda r: r['analysis']['totalTravel']), color='#3b7a9e')
    axes[0].set_title('Total Ant Travel (180 s)')
    axes[0].set_xticks(x)
    axes[0].set_xticklabels(labels, fontsize=7.5)
    axes[0].grid(axis='y', alpha=0.25)

    axes[1].bar(x, means_for(lambda r: r['analysis']['blockedFrames']), color='#c26a3b')
    axes[1].set_title('Collision-Blocked Frames (180 s)')
    axes[1].set_xticks(x)
    axes[1].set_xticklabels(labels, fontsize=7.5)
    axes[1].grid(axis='y', alpha=0.25)

    axes[2].bar(x, means_for(lambda r: r['acousticEnvelopeLate']['cv']), color='#4a8f5c')
    axes[2].set_title('Acoustic Envelope Burstiness (CV, 60–180 s)')
    axes[2].set_xticks(x)
    axes[2].set_xticklabels(labels, fontsize=7.5)
    axes[2].grid(axis='y', alpha=0.25)

    fig.suptitle('Stage 2 Closed-Loop Acoustic Climate Ablations & Over-Coupling Counterexamples', fontsize=11, y=0.98)
    fig.tight_layout()
    fig.savefig(VISUAL_DIR / 'fig4-climate-ablation-comparison.png', dpi=150)
    plt.close(fig)


if __name__ == '__main__':
    plot_fig1_evolution()
    plot_fig2_fatigue()
    plot_fig3_acoustics()
    plot_fig4_climate()
    print('Generated figures in', VISUAL_DIR)
