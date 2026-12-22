# Demo Recording Notes

## Environment Findings

- **OBS Studio:** Not installed on this machine.
- **FFmpeg:** Installed (`ffmpeg 9.1-full_build-www.gyan.dev`), which supports Windows screen capture (`gdigrab`) and post-processing/duration verification.
- **Browser:** Google Chrome and Microsoft Edge are installed.
- **No synthetic footage:** Do not fabricate a 6-hour run or fake terminal output. Record `demo/demo.mp4` only after:
  1. `tirion auth` is configured and a real Tirion repair session can be shown.
  2. `mohan25355/DRIFTGUARD-AI` is linked on SonarQube Cloud with a passing Quality Gate on `main`.
  3. The genuine 6-hour unattended run (`npm run night-shift -- --hours 6 --interval 300`) has completed and retained real timestamped JSONL logs in `runs/`.

## Quick Recording Command (Optional via FFmpeg)

To capture your primary display on Windows 11 with FFmpeg (stop with `q`):

```powershell
ffmpeg -f gdigrab -framerate 30 -i desktop -c:v libx264 -preset fast -pix_fmt yuv420p demo/raw/capture.mp4
```

Verify final duration is **≤ 180 seconds**:

```powershell
ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 demo/demo.mp4
```

Alternatively, install OBS Studio (`winget install OBSProject.OBSStudio`) or use Windows Snipping Tool / Xbox Game Bar (`Win + Alt + R`) for crisp mic + screen capture, then save the final exported video to `demo/demo.mp4`.
