from contextlib import asynccontextmanager
from io import BytesIO

import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from PIL import UnidentifiedImageError
from tensorflow import keras

if __package__:
	from .predict import (
		IMAGE_SIZE,
		MIN_PLANT_CONFIDENCE,
		load_model_and_classes,
		load_plant_filter,
	)
	from .preprocessing import resize_with_pad
else:
	from predict import (
		IMAGE_SIZE,
		MIN_PLANT_CONFIDENCE,
		load_model_and_classes,
		load_plant_filter,
	)
	from preprocessing import resize_with_pad


MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024


@asynccontextmanager
async def lifespan(app: FastAPI):
	app.state.plant_filter_model, app.state.plant_filter_class_names = load_plant_filter()
	app.state.model, app.state.class_names = load_model_and_classes()
	yield


app = FastAPI(
	title="Sarawak Plant Identification API",
	description="Detects whether an uploaded image contains a plant and identifies its species.",
	lifespan=lifespan,
)


def predict_image(image_bytes: bytes, app_state):
	try:
		image = keras.utils.load_img(BytesIO(image_bytes))
	except (UnidentifiedImageError, OSError, ValueError) as error:
		raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.") from error

	image_array = keras.utils.img_to_array(image)
	image_array = resize_with_pad(image_array, IMAGE_SIZE).numpy()
	image_batch = np.expand_dims(image_array, axis=0)

	plant_index = app_state.plant_filter_class_names.index("plant")
	plant_confidence = float(
		app_state.plant_filter_model.predict(image_batch, verbose=0)[0][plant_index]
	)

	if plant_confidence < MIN_PLANT_CONFIDENCE:
		return {
			"detected": False,
			"message": "plant not detected, try again",
			"plant_confidence": plant_confidence,
		}

	predictions = app_state.model.predict(image_batch, verbose=0)[0]
	best_index = int(np.argmax(predictions))

	return {
		"detected": True,
		"message": "Plant detected.",
		"species": app_state.class_names[best_index],
		"confidence": float(predictions[best_index]),
		"plant_confidence": plant_confidence,
	}


@app.get("/health")
def health_check():
	return {"status": "ok"}


@app.post("/predict")
async def predict(file: UploadFile = File(...)):
	image_bytes = await file.read(MAX_IMAGE_SIZE_BYTES + 1)
	if not image_bytes:
		raise HTTPException(status_code=400, detail="Uploaded image is empty.")
	if len(image_bytes) > MAX_IMAGE_SIZE_BYTES:
		raise HTTPException(status_code=413, detail="Image exceeds the 10 MB limit.")

	return await run_in_threadpool(predict_image, image_bytes, app.state)
