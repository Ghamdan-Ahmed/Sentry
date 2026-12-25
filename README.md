# Sentry

**What happened while the door was still closed?**

![Sentry enclosure and magnetic contact, product rendering](docs/images/sentry.jpg)

A visitor knocks twice. A few minutes later, someone pulls hard on the locked handle. In both cases the magnet stays next to the switch. A contact sensor reports the same thing both times.

We taped a phone to a door to see how much of that difference we could pick up through movement alone. Sentry combines a motion classifier with rotation, impact timing and magnetic contact. The prototype runs locally, without a camera, microphone or subscription.

[Run the demo](#run-the-demo) · [Knocking vs. shaking](#knocking-vs-shaking) · [Results](#results) · [Hardware](#hardware)

## Run the demo

Use Python 3.11. The commands below are for Windows PowerShell. The apartment loads Three.js from a CDN, so keep an internet connection for that view. The Python server runs inference locally using the included models.

```powershell
git clone https://github.com/Ghamdan-Ahmed/Sentry.git
cd Sentry
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py
```

Open [localhost:8000](http://localhost:8000). Leave the terminal running. Press Ctrl+C to stop. The [status endpoint](http://localhost:8000/api/status) reports which models loaded. A static file server can display the interface but cannot answer prediction requests.

### Try it in a minute

1. **Lock the door** and arm the system. Select **Knock**, hold over the wood and release.
2. Once the vibration settles, open **Analysis** and analyze the motion. Compare the model scores with the final decision.
3. Let the nine-second sample window clear. Select **Grab** and shake the locked handle for two seconds. Analyze again.
4. Check **Incidents** to replay a captured alert or export its samples. Disarm before trying a normal opening.
5. Close the door and choose **Inspect device → Explore hardware**. Click a component to bring it forward.

## Knocking vs. shaking

In one simulated heavy knock the Random Forest scored shaking at **66.5%**. The door barely rotated and the impact faded quickly. The decision layer called it a knock. In a separate sustained shake the model scored shaking at **83%** and the decision layer agreed.

Both interactions ended with **0.1° of net rotation**. That number alone misses the back-and-forth movement. Sentry also checks how much rotation accumulated along the way and how long the vibration lasted.

The **Monitor** tab responds directly to simulator gestures and security rules. **Analysis** sends the simulated sensor readings to Python. The model scores and the combined decision are displayed separately so you can see disagreements. A short accidental bump can still resemble a knock. An alert describes activity, not a person's intent.

[Knock recordings, timing rules and repeatable tests](docs/knocking.md)

## Results

We recorded linear acceleration and angular velocity with phyphox at a target rate of 100 Hz. The training pipeline extracts 33 features and fits a 200-tree Random Forest. The saved five-fold comparison covers **109 active samples**.

| Input | Mean fold accuracy | Macro F1 |
| --- | ---: | ---: |
| Full recordings | 96.32% | 95.38% |
| Trimmed motion segments | 73.46% | 73.79% |

We expected trimming quiet periods to help. Accuracy fell by 22.86 percentage points, so we kept the full-recording classifier as the primary model.

The baseline got **105 of 109** out-of-fold predictions right. The event counts were closing (22), knocking (10), opening (25), shaking (20), slamming (32).

The comparison used 11 idle windows for training only. They came from one recording, so we cannot estimate idle performance from this run. The scores apply to the recorded dataset. They do not measure the simulator, combined alert logic or performance on unseen doors.

[Metrics](results/model_comparison.json) · [Full recording predictions](results/baseline_predictions.csv) · [Segment predictions](results/segmented_predictions.csv)

## Hardware

![Exploded assembly in the interactive hardware viewer](docs/images/hardware.png)

The **45 × 16 × 12 mm** housing mounts inside the apartment. The smaller magnet stays on the frame. The CAD layout places a BMI270 motion sensor, DRV5032 magnetic switch and nRF52832 Bluetooth controller on a 12 × 38 mm board with a CR1025 cell behind it.

[STEP assembly](hardware/Sentry_V2.step) · [GLB model](hardware/Sentry_V2.glb) · [Standalone viewer](web/Sentry_Inspect.html)

Download the HTML file and open it in a browser to inspect the hardware offline. The viewer adds surface details to the CAD geometry. The physical recordings came from phones. The electronics layout is a design model, with board routing, battery life and magnetic switching distance still to test.

## Code and data

| File | Role |
| --- | --- |
| [process.py](process.py) | Clean CSVs and extract features |
| [motion.py](motion.py) | Find motion segments and compute rotation |
| [src/experiment.py](src/experiment.py) | Compare preprocessing methods |
| [src/train_final.py](src/train_final.py) | Fit the final model |
| [server.py](server.py) | Serve the demo, score samples and combine evidence |
| [web](web/) | Apartment, monitor and incident playback |
| [tests/smoke.py](tests/smoke.py) | Check the local API and a synthetic impact |

Run `.\.venv\Scripts\python.exe tests\smoke.py` from the repository root. The test starts its own temporary server. Training is optional. Regenerating features or training models can replace saved artifacts, so use a separate branch for experiments.

The hardware viewer includes [Three.js](web/Three-LICENSE.txt).
