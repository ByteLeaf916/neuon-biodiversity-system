
import json
import numpy as np

from pathlib import Path
from tensorflow import keras

if __package__:
    from .preprocessing import resize_with_pad
else:
    from preprocessing import resize_with_pad


# ==========================================
# CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
MODEL_DIR = BASE_DIR / "models"

MODEL_PATH = MODEL_DIR / "sarawak_plant_model.keras"
CLASS_NAMES_PATH = MODEL_DIR / "class_names.json"
PLANT_FILTER_MODEL_PATH = MODEL_DIR / "plant_filter_model.keras"
PLANT_FILTER_CLASS_NAMES_PATH = MODEL_DIR / "plant_filter_class_names.json"

IMAGE_SIZE = (224, 224)
TOP_K = 5
MIN_PLANT_CONFIDENCE = 0.70


# ==========================================
# LOAD MODEL AND CLASS NAMES
# ==========================================

def load_model_and_classes():

    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model not found: {MODEL_PATH}"
        )

    if not CLASS_NAMES_PATH.exists():
        raise FileNotFoundError(
            f"Class names file not found: {CLASS_NAMES_PATH}"
        )

    print("Loading plant identification model...")

    model = keras.models.load_model(MODEL_PATH)

    with open(CLASS_NAMES_PATH, "r") as file:
        class_names = json.load(file)

    print("Model loaded successfully!")
    print(f"Number of species: {len(class_names)}")

    if model.output_shape[-1] != len(class_names):
        raise ValueError(
            "The number of model output classes does not "
            "match the number of class names!"
        )

    return model, class_names


def load_plant_filter():

    if not PLANT_FILTER_MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Plant filter model not found: {PLANT_FILTER_MODEL_PATH}. "
            "Train it with train_plant_filter.py first."
        )

    if not PLANT_FILTER_CLASS_NAMES_PATH.exists():
        raise FileNotFoundError(
            f"Plant filter class names file not found: "
            f"{PLANT_FILTER_CLASS_NAMES_PATH}"
        )

    model = keras.models.load_model(PLANT_FILTER_MODEL_PATH)

    with open(PLANT_FILTER_CLASS_NAMES_PATH, "r") as file:
        class_names = json.load(file)

    if model.output_shape[-1] != len(class_names):
        raise ValueError(
            "The plant filter output classes do not match its class names!"
        )

    if "plant" not in class_names:
        raise ValueError("The plant filter class names must include 'plant'.")

    return model, class_names


# ==========================================
# IDENTIFY PLANT
# ==========================================

def identify_plant(
    image_path,
    model,
    class_names,
    plant_filter_model,
    plant_filter_class_names
):

    image_path = Path(image_path)

    if not image_path.is_absolute():
        image_path = BASE_DIR / image_path

    if not image_path.exists():
        raise FileNotFoundError(
            f"Image not found: {image_path.resolve()}"
        )

    print("\n" + "=" * 45)
    print("SARAWAK PLANT IDENTIFICATION")
    print("=" * 45)

    print(f"Image: {image_path.name}")

    # Load image
    image = keras.utils.load_img(
        image_path
    )

    print(f"Image dimensions: {image.size}")

    # Convert image into numerical array
    image_array = keras.utils.img_to_array(image)
    image_array = resize_with_pad(image_array, IMAGE_SIZE).numpy()

    # Add batch dimension
    image_batch = np.expand_dims(image_array, axis=0)

    plant_index = plant_filter_class_names.index("plant")
    plant_confidence = float(
        plant_filter_model.predict(image_batch, verbose=0)[0][plant_index]
    )

    print(f"Plant confidence: {plant_confidence * 100:.2f}%")

    if plant_confidence < MIN_PLANT_CONFIDENCE:
        print("Image rejected: plant confidence is below 70%.")
        return None, plant_confidence

    # Run prediction
    predictions = model.predict(
        image_batch,
        verbose=0
    )[0]

    # Get highest predictions
    top_indices = np.argsort(predictions)[::-1][:TOP_K]

    print("\nTop predictions:")
    print("-" * 45)

    for rank, index in enumerate(top_indices, start=1):

        species = class_names[index]
        confidence = predictions[index] * 100

        print(
            f"{rank}. {species}: {confidence:.2f}%"
        )

    # Final prediction
    best_index = top_indices[0]

    print("-" * 45)
    print(f"Predicted species: {class_names[best_index]}")
    print(f"Confidence: {predictions[best_index] * 100:.2f}%")
    print("=" * 45)

    return class_names[best_index], float(predictions[best_index])


# ==========================================
# MAIN
# ==========================================

if __name__ == "__main__":

    plant_filter_model, plant_filter_class_names = load_plant_filter()
    model, class_names = load_model_and_classes()

    # Change this to the image you want to identify
    test_image = BASE_DIR / "test_plant.jpg"

    identify_plant(
        test_image,
        model,
        class_names,
        plant_filter_model,
        plant_filter_class_names
    )
