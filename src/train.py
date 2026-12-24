from pathlib import Path
import pandas as pd
import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, classification_report

root = Path(__file__).resolve().parent.parent
filepath = root / "data" / "processed" / "features.csv"
modelpath = root / "models"


def loadData():
    data = pd.read_csv(filepath)
    data = data[data["Gyroscope Available"] == True]
    return data


def splitData(data):
    idle = data[data["Label"] == "Idle"]
    other = data[data["Label"] != "Idle"]

    training, testing = train_test_split(
        other, test_size=0.2, random_state=42,
        stratify=other["Label"]
    )

    training = pd.concat([training, idle])
    return training, testing


def main():
    data = loadData()
    training, testing = splitData(data)

    remove = [
        "Batch", "Recording", "Window", "Label",
        "Sample Count", "Dropped Rows",
        "Gyroscope Available", "Duration"
    ]

    xtrain = training.drop(columns=remove)
    xtest = testing.drop(columns=remove)
    ytrain = training["Label"]
    ytest = testing["Label"]

    print("Training samples:", len(xtrain))
    print("Testing samples:", len(xtest))
    print("Features:", xtrain.shape[1])

    model = RandomForestClassifier(
        n_estimators=200,
        random_state=42,
        class_weight="balanced",
        n_jobs=-1
    )

    model.fit(xtrain, ytrain)
    results = model.predict(xtest)

    score = accuracy_score(ytest, results)
    print(f"Accuracy: {score:.2%}")
    print(classification_report(ytest, results, zero_division=0))

    modelpath.mkdir(exist_ok=True)
    joblib.dump(model, modelpath / "full_sensor_model.joblib")

    print("Saved model")


if __name__ == "__main__":
    main()