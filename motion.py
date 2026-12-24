import numpy as np
import pandas as pd


ACCEL = ["accel_x", "accel_y", "accel_z"]
GYRO = ["gyro_x", "gyro_y", "gyro_z"]


def segment_motion(frame):
    frame = frame.copy()

    columns = ["time"] + ACCEL + GYRO

    frame = frame.dropna(subset=columns)
    frame = frame.sort_values("time")
    frame = frame.drop_duplicates("time")
    frame = frame.reset_index(drop=True)

    if len(frame) < 20:
        raise ValueError("Insufficient sensor samples.")

    time = frame["time"].to_numpy()

    accel = np.linalg.norm(
        frame[ACCEL].to_numpy(),
        axis=1
    )

    gyro = np.linalg.norm(
        frame[GYRO].to_numpy(),
        axis=1
    )

    dt = float(np.median(np.diff(time)))

    if dt <= 0:
        raise ValueError("Invalid timestamps.")

    smoothing = max(
        3,
        min(25, round(0.05 / dt))
    )

    accel_smooth = (
        pd.Series(accel)
        .rolling(
            smoothing,
            center=True,
            min_periods=1
        )
        .mean()
        .to_numpy()
    )

    gyro_smooth = (
        pd.Series(gyro)
        .rolling(
            smoothing,
            center=True,
            min_periods=1
        )
        .mean()
        .to_numpy()
    )

    active = (
        (accel_smooth > 0.19) |
        (gyro_smooth > 0.04)
    )

    indices = np.flatnonzero(active)

    if len(indices) < 4:
        return frame, "Stationary window"

    groups = []

    start = indices[0]
    previous = indices[0]

    for index in indices[1:]:
        if time[index] - time[previous] > 0.5:
            groups.append((start, previous))
            start = index

        previous = index

    groups.append((start, previous))

    groups = [
        (start, end)
        for start, end in groups
        if end - start >= 3
    ]

    if not groups:
        return frame, "Full window"

    start, end = groups[-1]

    before = time[start] - 0.30
    after = time[end] + 0.40

    result = frame[
        (frame["time"] >= before) &
        (frame["time"] <= after)
    ].copy()

    if len(result) < 20:
        return frame, "Full window"

    result["time"] -= result["time"].iloc[0]

    return result.reset_index(drop=True), "Motion segment"


def physical_evidence(frame):
    time = frame["time"].to_numpy()
    y = frame["gyro_y"].to_numpy()

    dt = np.diff(time)

    signed_rotation = np.sum(
        (y[:-1] + y[1:]) * dt / 2
    )

    absolute_rotation = np.sum(
        (np.abs(y[:-1]) + np.abs(y[1:])) * dt / 2
    )

    accel = np.linalg.norm(
        frame[ACCEL].to_numpy(),
        axis=1
    )

    gyro = np.linalg.norm(
        frame[GYRO].to_numpy(),
        axis=1
    )

    direction_consistency = (
        abs(signed_rotation) /
        max(absolute_rotation, 0.000001)
    )

    return {
        "signedRotation": float(
            np.degrees(signed_rotation)
        ),

        "absoluteRotation": float(
            np.degrees(absolute_rotation)
        ),

        "consistency": float(direction_consistency),

        "peakAccel": float(np.max(accel)),

        "peakGyro": float(np.max(gyro)),

        "meanGyroY": float(np.mean(y)),

        "duration": float(time[-1] - time[0])
    }