# MIDI → 오케스트라 음원(FluidR3 GM) → 반복 구간 자르기 → 음량 맞춤 → Opus
import json, subprocess, sys

OUT = sys.argv[1]
SF = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
meta = json.load(open(f'{OUT}/meta.json'))


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-2000:])
        raise SystemExit(1)
    return r


for name, m in meta.items():
    wav = f'{OUT}/{name}.wav'
    run(['fluidsynth', '-ni', '-q', '-g', '0.45', '-r', '48000', '-R', '1', '-C', '0',
         '-o', 'synth.reverb.room-size=0.82', '-o', 'synth.reverb.damp=0.3', '-o', 'synth.reverb.width=1.0', '-o', 'synth.reverb.level=0.85',
         '-o', 'synth.polyphony=512', '-F', wav, SF, f'{OUT}/{name}.mid'])
    L = m['sec']
    trim = f'atrim=start={L:.4f}:end={2 * L:.4f},asetpts=PTS-STARTPTS,' if m['loop'] else ''
    # 저음을 살짝 키워 웅장하게, 가장 높은 쪽 거친 소리는 줄임
    eq = 'equalizer=f=70:t=q:w=1:g=3,equalizer=f=9000:t=q:w=1:g=-2,'
    # 1차: 음량 측정
    r = run(['ffmpeg', '-hide_banner', '-nostats', '-i', wav, '-af', trim + eq + 'loudnorm=I=-17:TP=-1.5:LRA=14:print_format=json', '-f', 'null', '-'])
    txt = r.stderr
    js = json.loads(txt[txt.rindex('{'):txt.rindex('}') + 1])
    ln = (f"loudnorm=I=-17:TP=-1.5:LRA=14:measured_I={js['input_i']}:measured_TP={js['input_tp']}:measured_LRA={js['input_lra']}"
          f":measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true")
    fade = '' if m['loop'] else f',afade=t=out:st={max(0, L + 2):.2f}:d=2'
    run(['ffmpeg', '-y', '-hide_banner', '-nostats', '-i', wav, '-af', trim + eq + ln + ',alimiter=limit=0.89:level=false,aresample=48000' + fade,
         '-c:a', 'libopus', '-b:a', '80k', '-vbr', 'on', f'{OUT}/{name}.ogg'])
    p = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,size', '-of', 'csv=p=0', f'{OUT}/{name}.ogg'], capture_output=True, text=True).stdout.strip()
    print(name, 'input_i', js['input_i'], '→', p)
