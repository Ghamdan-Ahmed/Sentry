# Knocking vs. shaking

A hard knock can produce a larger acceleration peak than a shake. To tell them apart, the decision layer checks how long the impact lasts, how quickly it settles and how much the door rotates.

## Recorded examples

This branch contains 20 tracked knock CSVs. The saved baseline evaluation includes 10 knock samples, of which 9 were classified as knocking. File counts and evaluation counts can differ. Adding a recording does not rerun training or cross-validation.

Keep the original P1 and P2 paths. The batch and filename are used to identify recordings.

- [data/raw/P1/P1_knock_001.csv](../data/raw/P1/P1_knock_001.csv)
- [data/raw/P1/P1_knock_002.csv](../data/raw/P1/P1_knock_002.csv)
- [data/raw/P1/P1_knock_003.csv](../data/raw/P1/P1_knock_003.csv)
- [data/raw/P1/P1_knock_004.csv](../data/raw/P1/P1_knock_004.csv)
- [data/raw/P1/P1_knock_005.csv](../data/raw/P1/P1_knock_005.csv)
- [data/raw/P1/P1_knock_006.csv](../data/raw/P1/P1_knock_006.csv)
- [data/raw/P1/P1_knock_007.csv](../data/raw/P1/P1_knock_007.csv)
- [data/raw/P1/P1_knock_008.csv](../data/raw/P1/P1_knock_008.csv)
- [data/raw/P1/P1_knock_009.csv](../data/raw/P1/P1_knock_009.csv)
- [data/raw/P1/P1_knock_010.csv](../data/raw/P1/P1_knock_010.csv)
- [data/raw/P2/P2_knock_001.csv](../data/raw/P2/P2_knock_001.csv)
- [data/raw/P2/P2_knock_002.csv](../data/raw/P2/P2_knock_002.csv)
- [data/raw/P2/P2_knock_003.csv](../data/raw/P2/P2_knock_003.csv)
- [data/raw/P2/P2_knock_004.csv](../data/raw/P2/P2_knock_004.csv)
- [data/raw/P2/P2_knock_005.csv](../data/raw/P2/P2_knock_005.csv)
- [data/raw/P2/P2_knock_006.csv](../data/raw/P2/P2_knock_006.csv)
- [data/raw/P2/P2_knock_007.csv](../data/raw/P2/P2_knock_007.csv)
- [data/raw/P2/P2_knock_008.csv](../data/raw/P2/P2_knock_008.csv)
- [data/raw/P2/P2_knock_009.csv](../data/raw/P2/P2_knock_009.csv)
- [data/raw/P2/P2_knock_010.csv](../data/raw/P2/P2_knock_010.csv)

## Short impact rule

For the simulated door, the contact must stay closed through the input window. The motion segment must have at most 4 degrees of accumulated hinge rotation and a peak acceleration of at least 0.65 m/s².

The rule counts samples above the larger of 0.36 m/s² and 9% of the peak. Gaps over 90 ms separate bursts. Each burst may last up to 190 ms, with at most five bursts and at least 140 ms of settling time after the last one. These are simulator settings. See [server.py](../server.py) for the implementation.

## Manual checks

Clear the previous sample window between trials. Record the action, model scores and final decision separately.

| Trial | What to check |
| --- | --- |
| One firm knock | Short impact, stable contact, final decision Knocking |
| Three spaced knocks | Check whether the analysis captures all three bursts |
| Locked handle shaken for two seconds | Check for a mistaken knock override |
| Normal closing | Confirm contact changes and the direction agrees |
| Nearby footsteps and accidental contact | Record false alerts, including any false knocks |

Use the Analysis tab for this comparison. Monitor logs simulator gestures directly.
