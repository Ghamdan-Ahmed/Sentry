# Sentry

**A subscription-free door security system that recognizes activity even when the door remains closed.**

### [Launch the interactive demo ↗](https://sentry-door.onrender.com/)

No installation or account required. The demo runs in your browser with a hosted Python backend. Allow up to a minute for the server to wake up after periods of inactivity.

[How it works](#how-it-works) · [Interactive demo](#interactive-demo) · [Machine learning](#machine-learning) · [Results](#results) · [Hardware](#hardware) · [Local installation](#local-installation)

![Sentry enclosure and magnetic contact](docs/images/sentry.jpg)

## Overview

A visitor knocks twice. A few minutes later, someone repeatedly pulls on the locked handle. In both situations, a conventional magnetic contact sensor reports exactly the same thing. The door is closed.

Sentry was built to distinguish between those interactions.

We collected physical motion data from doors using smartphone sensors, trained a machine learning classifier, designed a compact sensor enclosure and developed an interactive 3D environment where anyone can experiment with the detection system.

We also believe that basic home security should be available for a reasonable, one-time purchase. Sentry was designed around that principle, with no subscription requirement, camera or microphone.

## How it works

Sentry combines three sources of information to interpret activity at a door.

| Component | Function |
| --- | --- |
| Accelerometer | Measures acceleration, sudden impacts and vibrations |
| Gyroscope | Measures rotational velocity and direction |
| Magnetic contact | Determines whether the door and frame are aligned |

The detection pipeline combines machine learning predictions with physical measurements such as impact duration, accumulated rotation, directional consistency and magnetic contact.

Sentry recognizes six activity categories.

- Idle
- Opening
- Closing
- Knocking
- Shaking
- Slamming

A separate security layer monitors suspicious activity and generates alerts when the system is armed.

## Interactive demo

**[Open Sentry in your browser](https://sentry-door.onrender.com/)**

The demonstration recreates an apartment entrance with an interactive door, adjustable sensor placement and simulated motion readings processed by the trained classification models.

### Things to try

1. **Open and close the door.** Drag the handle downward to open and upward to close. Watch the accelerometer and gyroscope respond.
2. **Knock on the door.** Select Knock, hold the mouse button to increase impact strength and release.
3. **Analyze the movement.** Open Analysis and select Analyze motion to compare the Random Forest prediction with the final detection.
4. **Test forced entry detection.** Lock the door, arm the system and repeatedly shake the handle. Observe the alert while the magnetic contact remains aligned.
5. **Review an incident.** Open Incidents to replay captured activity or export the associated sensor readings.
6. **Explore the hardware.** Close the door and select Inspect device, followed by Explore hardware. Separate the assembly and select individual components.

Allow the nine-second sample window to clear between independent motion classification tests.

### Additional features

- Real-time acceleration and gyroscope graphs
- Adjustable sensor mounting positions
- Sensitivity maps and impact wave visualization
- Environmental interference testing
- Incident history and playback
- CSV export
- Interactive hardware assembly
- Model performance comparison

## Machine learning

### Data collection

We mounted smartphones directly onto doors and used phyphox to record linear acceleration and angular velocity at a target sampling rate of 100 Hz.

The recordings covered ordinary door movements, impacts, aggressive shaking and periods of inactivity.

Our preprocessing pipeline cleans the recordings, removes recording-related disturbances and extracts 33 numerical features describing motion intensity, variability, rotation and duration.

### Classification

The primary classifier is a Random Forest consisting of 200 decision trees.

We evaluated two preprocessing approaches.

- **Full recordings** preserve the original recording window and surrounding motion context.
- **Segmented recordings** isolate periods of detected movement and remove surrounding inactivity.

Both models are included in the repository. The full-recording model serves as the primary classifier, while the segmented model provides an experimental comparison.

### Sensor fusion

One of the most interesting problems we encountered during development was distinguishing a heavy knock from sustained shaking.

Both interactions can produce significant acceleration peaks. Their motion patterns, however, differ considerably.

A knock typically produces a brief impact followed by rapidly diminishing vibrations. Shaking produces repeated changes in force over a longer period.

Sentry evaluates these characteristics alongside the model prediction to determine the final activity classification.

## Knocking vs. shaking

During development, we observed the following results from two separate simulated interactions.

| Measurement | Heavy knock | Sustained shaking |
| --- | ---: | ---: |
| Random Forest prediction | Shaking | Shaking |
| Shaking model score | 66.5% | 83.0% |
| Net rotation | 0.1° | 0.1° |
| Final detection | **Knocking** | **Shaking** |

Despite both interactions producing nearly identical net rotation, the duration and distribution of movement provided additional information that helped distinguish them.

The heavy knock settled quickly while the door remained closed. The sustained shaking produced repeated movement over time.

The dashboard displays the model prediction and final detection separately so users can inspect how the system reaches its conclusions.

The Monitor tab responds directly to simulator gestures and security rules. The Analysis tab sends simulated sensor readings to the Python classification backend.

[View knock recordings, detection logic and repeatable tests](docs/knocking.md)

## Results

The primary Random Forest achieved **96.32% mean accuracy** across five-fold cross-validation on 109 recorded active-motion samples.

| Model | Mean accuracy | Macro F1 |
| --- | ---: | ---: |
| Full-recording Random Forest | **96.32%** | **95.38%** |
| Segmented Random Forest | 73.46% | 73.79% |

The full-recording classifier correctly classified 105 of 109 out-of-fold predictions.

### Evaluation dataset

| Activity | Samples |
| --- | ---: |
| Opening | 25 |
| Closing | 22 |
| Knocking | 10 |
| Shaking | 20 |
| Slamming | 32 |
| **Total evaluated** | **109** |

An additional 11 idle windows were used during training. These originated from a single continuous recording and were excluded from the evaluation to avoid treating closely related windows as independent observations.

### What we learned

We initially expected removing inactive portions of each recording to improve classification.

Instead, segmentation reduced mean accuracy by 22.86 percentage points. The full recordings preserved information that proved useful to the classifier, including the duration and surrounding context of each interaction.

This result informed our decision to retain the full-recording Random Forest as the primary model.

The reported performance applies to the recorded evaluation dataset. Performance across unfamiliar doors, the interactive simulation and the complete security alert system requires separate evaluation.

[Evaluation metrics](results/model_comparison.json) · [Baseline predictions](results/baseline_predictions.csv) · [Segmented predictions](results/segmented_predictions.csv)

## Hardware

![Exploded Sentry assembly](docs/images/hardware.png)

The hardware design consists of a compact door-mounted sensor and a smaller magnetic enclosure attached to the surrounding frame.

The enclosure was designed in Autodesk Fusion and incorporated into the interactive hardware viewer.

### Specifications

| Component | Specification |
| --- | --- |
| Main enclosure | 45 × 16 × 12 mm |
| Circuit board | 12 × 38 mm |
| Motion sensor | Bosch BMI270 |
| Magnetic switch | Texas Instruments DRV5032 |
| Bluetooth controller | Nordic nRF52832 |
| Battery | CR1025 coin cell |
| Status indicator | LED with light guide |
| Mounting | Interior door and frame |

### Design files

- [STEP assembly](hardware/Sentry_V2.step)
- [GLB model](hardware/Sentry_V2.glb)
- [Interactive hardware viewer](web/Sentry_Inspect.html)

The standalone HTML viewer can be downloaded and opened directly in a browser. It includes an exploded assembly, individual component inspection, zoom and rotation controls.

The hardware design represents the intended physical implementation. The motion recordings used for development were collected using smartphone sensors.

## Technology stack

| Area | Technologies |
| --- | --- |
| Machine learning | Python, scikit-learn, Random Forest |
| Data processing | NumPy, pandas, SciPy |
| Model persistence | Joblib |
| Data collection | phyphox |
| Frontend | JavaScript, HTML, CSS |
| 3D rendering | Three.js, WebGL |
| Backend | Python, Flask |
| Deployment | Render, Gunicorn |
| Hardware design | Autodesk Fusion |
| Version control | Git, GitHub |

## Local installation

The [hosted demonstration](https://sentry-door.onrender.com/) is available without installation.

To run Sentry locally or experiment with the source code, use Python 3.11 and the following commands in Windows PowerShell.

### 1. Clone the repository

```powershell
git clone https://github.com/Ghamdan-Ahmed/Sentry.git
cd Sentry
```

### 2. Create a virtual environment

```powershell
py -3.11 -m venv .venv
```

### 3. Install dependencies

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 4. Start the application

```powershell
.\.venv\Scripts\python.exe server.py
```

Open [http://localhost:8000](http://localhost:8000) in your browser.

The trained models are included in the repository, so retraining is unnecessary.

The local Python server handles model inference. The apartment environment loads Three.js from a CDN and requires an internet connection for those dependencies.

Press Ctrl+C to stop the server.

### Verify the installation

```powershell
.\.venv\Scripts\python.exe tests\smoke.py
```

The smoke test checks model availability, hardware viewer delivery, API responses and the classification of a synthetic knock.

## API

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/status` | GET | Model availability and configuration |
| `/api/predict` | POST | Motion classification and sensor fusion |
| `/api/evaluation` | GET | Saved model evaluation results |

[Live model status](https://sentry-door.onrender.com/api/status) · [Live evaluation results](https://sentry-door.onrender.com/api/evaluation)

## Repository structure

| File or directory | Purpose |
| --- | --- |
| [data/raw](data/raw/) | Original sensor recordings |
| [data/processed](data/processed/) | Extracted motion features |
| [models](models/) | Trained classifiers and metadata |
| [results](results/) | Evaluation metrics and predictions |
| [hardware](hardware/) | CAD assembly and 3D models |
| [web](web/) | Interactive apartment, dashboard and hardware viewer |
| [docs](docs/) | Technical documentation and project images |
| [process.py](process.py) | Data cleaning and feature extraction |
| [motion.py](motion.py) | Motion segmentation and rotation calculations |
| [src/experiment.py](src/experiment.py) | Preprocessing comparison |
| [src/train_final.py](src/train_final.py) | Final classifier training |
| [server.py](server.py) | Local server and motion classification |
| [deployment.py](deployment.py) | Hosted application backend |
| [tests/smoke.py](tests/smoke.py) | Automated integration checks |

## Future development

The next stage of Sentry focuses on translating the software and hardware design into a manufactured device.

- Fabricate and assemble the circuit board.
- Evaluate battery consumption and Bluetooth communication.
- Test magnetic switching distances and mounting tolerances.
- Expand the dataset across different door materials, sizes and buildings.
- Measure false alarm rates during extended real-world operation.
- Investigate embedded classification for independent operation.

## Project

Sentry was developed for ForgeHacks 2026 as an exploration of affordable, privacy-conscious home security.

The project includes physical data collection, trained machine learning models, comparative evaluation, sensor fusion, hardware design and a publicly accessible interactive demonstration.

**[Try Sentry ↗](https://sentry-door.onrender.com/)**

---

The hardware viewer includes [Three.js](web/Three-LICENSE.txt).
