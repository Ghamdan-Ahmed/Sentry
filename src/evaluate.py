from pathlib import Path
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedKFold
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix

root = Path(__file__).resolve().parent.parent
results = root / "results"
results.mkdir(exist_ok=True)


def loadData():
    data = pd.read_csv(root / "data" / "processed" / "features.csv")
    return data[data["Gyroscope Available"] == True].copy()


def evaluate(data):
    remove = [
        "Batch", "Recording", "Window", "Label",
        "Sample Count", "Dropped Rows",
        "Gyroscope Available", "Duration"
    ]

    events = data[data["Label"] != "Idle"].reset_index(drop=True)
    idle = data[data["Label"] == "Idle"]

    x = events.drop(columns=remove)
    y = events["Label"]

    idleX = idle.drop(columns=remove)
    idleY = idle["Label"]

    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    scores = []
    predictions = []
    actual = []
    importance = []

    for i, (train, test) in enumerate(folds.split(x, y), start=1):
        xtrain = pd.concat([x.iloc[train], idleX], ignore_index=True)
        ytrain = pd.concat([y.iloc[train], idleY], ignore_index=True)

        model = RandomForestClassifier(
            n_estimators=200,
            random_state=42,
            class_weight="balanced",
            n_jobs=-1
        )

        model.fit(xtrain, ytrain)
        predicted = model.predict(x.iloc[test])

        score = accuracy_score(y.iloc[test], predicted)
        scores.append(score)
        predictions.extend(predicted)
        actual.extend(y.iloc[test])
        importance.append(model.feature_importances_)

        print(f"Fold {i}: {score:.2%}")

    print(f"\nAverage accuracy: {np.mean(scores):.2%}")
    print(f"Standard deviation: {np.std(scores):.2%}")
    print(f"Out-of-fold predictions: {len(actual)}")
    print(classification_report(actual, predictions, zero_division=0))

    plotMatrix(actual, predictions)
    plotFeatures(x.columns, np.mean(importance, axis=0))


def plotMatrix(actual, predictions):
    labels = sorted(set(actual) | set(predictions))
    matrix = confusion_matrix(actual, predictions, labels=labels)

    plt.figure(figsize=(9, 7))
    sns.heatmap(
        matrix,
        annot=True,
        fmt="d",
        cmap="Blues",
        xticklabels=labels,
        yticklabels=labels
    )

    plt.title("Sentry - Five-Fold Cross-Validation")
    plt.xlabel("Predicted event")
    plt.ylabel("Actual event")
    plt.tight_layout()
    plt.savefig(results / "confusion_matrix.png", dpi=300)
    plt.close()


def plotFeatures(columns, values):
    features = pd.Series(values, index=columns)
    features = features.nlargest(12).sort_values()

    plt.figure(figsize=(10, 7))
    features.plot.barh(color="#356A91")

    plt.title("Sentry - Feature Importance")
    plt.xlabel("Mean feature importance")
    plt.tight_layout()
    plt.savefig(results / "feature_importance.png", dpi=300)
    plt.close()


if __name__ == "__main__":
    data = loadData()
    evaluate(data)