# Sentry

**Residential security through motion analysis.**

Built for ForgeHacks December 2026.

## The idea
  A door being opened, slammed shut, or violently shaken produces
distinct patterns of movement. We wanted to see whether a machine
learning model could learn to distinguish between them using
motion data alone.
  Sentry is our attempt at building a small, hinge-mounted security
device that recognizes unusual door activity without requiring
cameras, microphones, or constant video surveillance.

## How it works
  We're using the accelerometers and gyroscopes in our phones
to prototype the sensing capabilities of the physical device.
  Each recording captures a specific interaction with a door.
These recordings will form the dataset used to train and
evaluate our classification model.

### Events we're tracking
| Event | Description |
|---|---|
  | Idle | No significant movement |
  | Opening | A door being opened normally |
  | Closing | A door being closed normally |
  | Slamming | A sudden, forceful closure |
  | Shaking | Repeated aggressive movement |

## Development
| Component | Technology |
|---|---|
  | Language | Python |
  | Data collection | phyphox |
  | Data processing | NumPy, Pandas |
  | Machine learning | Scikit-learn |
  | Product design | Autodesk Fusion |

## Data collection

All original sensor recordings belong in `data/raw/`.
Files follow a shared naming convention:

    P1_close_001.csv

- `P1` — Participant identifier
- `close` — Recorded event
- `001` — Recording number

## Roadmap
- [x] Initialize repository
- [ ] Collect motion data across multiple doors
- [ ] Clean and visualize sensor readings
- [ ] Extract relevant motion features
- [ ] Train and evaluate classification models
- [ ] Implement real-time detection
- [ ] Build monitoring dashboard
- [ ] Finalize physical enclosure design

---

*Currently in development.*
