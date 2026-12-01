import json
from pathlib import Path

import tensorflow as tf
from tensorflow import keras
from tensorflow.keras import layers
from tensorflow.keras.applications import MobileNetV2
from tensorflow.keras.applications.mobilenet_v2 import preprocess_input


BASE_DIR = Path(__file__).resolve().parent
DATASET_DIR = BASE_DIR / "dataset" / "plant_filter"
MODEL_DIR = BASE_DIR / "models"
MODEL_PATH = MODEL_DIR / "plant_filter_model.keras"
CLASS_NAMES_PATH = MODEL_DIR / "plant_filter_class_names.json"

IMAGE_SIZE = (224, 224)
BATCH_SIZE = 16
EPOCHS = 20
CLASS_NAMES = ["not_plant", "plant"]

MODEL_DIR.mkdir(parents=True, exist_ok=True)

train_ds = keras.utils.image_dataset_from_directory(
	DATASET_DIR / "train",
	class_names=CLASS_NAMES,
	image_size=IMAGE_SIZE,
	batch_size=BATCH_SIZE,
	label_mode="int",
	pad_to_aspect_ratio=True
)

val_ds = keras.utils.image_dataset_from_directory(
	DATASET_DIR / "validation",
	class_names=CLASS_NAMES,
	image_size=IMAGE_SIZE,
	batch_size=BATCH_SIZE,
	label_mode="int",
	pad_to_aspect_ratio=True
)

test_ds = keras.utils.image_dataset_from_directory(
	DATASET_DIR / "test",
	class_names=CLASS_NAMES,
	image_size=IMAGE_SIZE,
	batch_size=BATCH_SIZE,
	label_mode="int",
	shuffle=False,
	pad_to_aspect_ratio=True
)

with open(CLASS_NAMES_PATH, "w") as file:
	json.dump(CLASS_NAMES, file, indent=4)

AUTOTUNE = tf.data.AUTOTUNE
train_ds = train_ds.prefetch(AUTOTUNE)
val_ds = val_ds.prefetch(AUTOTUNE)
test_ds = test_ds.prefetch(AUTOTUNE)

augmentation = keras.Sequential([
	layers.RandomFlip("horizontal"),
	layers.RandomRotation(0.15),
	layers.RandomZoom(0.1),
])

base_model = MobileNetV2(
	input_shape=(*IMAGE_SIZE, 3),
	include_top=False,
	weights="imagenet"
)
base_model.trainable = False

inputs = keras.Input(shape=(*IMAGE_SIZE, 3))
x = augmentation(inputs)
x = preprocess_input(x)
x = base_model(x, training=False)
x = layers.GlobalAveragePooling2D()(x)
x = layers.Dropout(0.2)(x)
outputs = layers.Dense(len(CLASS_NAMES), activation="softmax")(x)
model = keras.Model(inputs, outputs)

model.compile(
	optimizer=keras.optimizers.Adam(learning_rate=0.001),
	loss="sparse_categorical_crossentropy",
	metrics=["accuracy"]
)

model.summary()

callbacks = [
	keras.callbacks.EarlyStopping(
		monitor="val_loss",
		patience=5,
		restore_best_weights=True
	)
]

model.fit(
	train_ds,
	validation_data=val_ds,
	epochs=EPOCHS,
	callbacks=callbacks
)

test_loss, test_accuracy = model.evaluate(test_ds)
print(f"Test accuracy: {test_accuracy * 100:.2f}%")
print(f"Test loss: {test_loss:.4f}")

model.save(MODEL_PATH)
print(f"Plant filter model saved to {MODEL_PATH}")
