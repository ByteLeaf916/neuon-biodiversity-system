import threading
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk
from types import SimpleNamespace

from PIL import Image, ImageTk

if __package__:
	from .api import predict_image
	from .predict import load_model_and_classes, load_plant_filter
else:
	from api import predict_image
	from predict import load_model_and_classes, load_plant_filter


class PlantIdentifierApp:
	def __init__(self, root):
		self.root = root
		self.root.title("Sarawak Plant Identifier")
		self.root.geometry("560x640")
		self.root.minsize(420, 500)

		self.state = SimpleNamespace()
		self.image_path = None
		self.preview_image = None
		self.busy = False

		self.status = tk.StringVar(value="Loading prediction models...")
		self.result = tk.StringVar(value="Choose an image to identify a plant.")

		content = ttk.Frame(root, padding=20)
		content.pack(fill=tk.BOTH, expand=True)

		ttk.Label(
			content,
			text="Sarawak Plant Identifier",
			font=("Segoe UI", 18, "bold"),
		).pack(pady=(0, 16))

		self.preview = ttk.Label(content, text="No image selected", anchor=tk.CENTER)
		self.preview.pack(fill=tk.BOTH, expand=True, pady=8)

		self.result_label = ttk.Label(
			content,
			textvariable=self.result,
			justify=tk.CENTER,
			anchor=tk.CENTER,
			wraplength=500,
			font=("Segoe UI", 12),
		)
		self.result_label.pack(fill=tk.X, pady=12)

		self.status_label = ttk.Label(content, textvariable=self.status, anchor=tk.CENTER)
		self.status_label.pack(fill=tk.X, pady=(0, 12))

		buttons = ttk.Frame(content)
		buttons.pack(fill=tk.X)

		self.choose_button = ttk.Button(
			buttons,
			text="Choose Image",
			command=self.choose_image,
		)
		self.choose_button.pack(side=tk.LEFT, expand=True, fill=tk.X, padx=(0, 6))

		self.predict_button = ttk.Button(
			buttons,
			text="Identify Plant",
			command=self.predict,
			state=tk.DISABLED,
		)
		self.predict_button.pack(side=tk.LEFT, expand=True, fill=tk.X, padx=(6, 0))

		threading.Thread(target=self.load_models, daemon=True).start()

	def load_models(self):
		try:
			self.state.plant_filter_model, self.state.plant_filter_class_names = load_plant_filter()
			self.state.model, self.state.class_names = load_model_and_classes()
		except Exception as error:
			self.root.after(0, self.show_model_error, str(error))
			return

		self.root.after(0, self.models_loaded)

	def models_loaded(self):
		self.status.set("Models ready. Choose an image to begin.")
		if self.image_path is not None:
			self.predict_button.configure(state=tk.NORMAL)

	def show_model_error(self, error):
		self.status.set("Unable to load prediction models.")
		messagebox.showerror("Model loading error", error, parent=self.root)

	def choose_image(self):
		path = filedialog.askopenfilename(
			parent=self.root,
			title="Select an image",
			filetypes=[
				("Image files", "*.jpg *.jpeg *.png *.bmp *.gif *.webp"),
				("All files", "*.*"),
			],
		)
		if not path:
			return

		self.image_path = Path(path)
		try:
			with Image.open(self.image_path) as image:
				preview = image.convert("RGB")
				preview.thumbnail((500, 360))
				self.preview_image = ImageTk.PhotoImage(preview)
		except (OSError, ValueError) as error:
			messagebox.showerror("Invalid image", "Could not open the selected image.", parent=self.root)
			self.image_path = None
			self.preview.configure(image="", text="No image selected")
			self.predict_button.configure(state=tk.DISABLED)
			self.status.set(str(error))
			return

		self.preview.configure(image=self.preview_image, text="")
		self.result.set(f"Selected: {self.image_path.name}")
		self.status.set("Ready to identify." if hasattr(self.state, "model") else "Loading models...")
		if hasattr(self.state, "model") and not self.busy:
			self.predict_button.configure(state=tk.NORMAL)

	def predict(self):
		if self.image_path is None or self.busy or not hasattr(self.state, "model"):
			return

		self.busy = True
		self.predict_button.configure(state=tk.DISABLED)
		self.choose_button.configure(state=tk.DISABLED)
		self.status.set("Analyzing image...")
		image_path = self.image_path
		threading.Thread(target=self.run_prediction, args=(image_path,), daemon=True).start()

	def run_prediction(self, image_path):
		try:
			image_bytes = image_path.read_bytes()
			result = predict_image(image_bytes, self.state)
		except Exception as error:
			self.root.after(0, self.show_prediction_error, str(error))
			return

		self.root.after(0, self.show_result, result)

	def show_result(self, prediction):
		self.busy = False
		self.choose_button.configure(state=tk.NORMAL)
		self.predict_button.configure(state=tk.NORMAL)

		if not prediction["detected"]:
			self.result.set("plant not detected, try again")
			self.status.set(f"Plant confidence: {prediction['plant_confidence']:.1%}")
			return

		self.result.set(
			f"Predicted plant: {prediction['species']}\n"
			f"Species confidence: {prediction['confidence']:.1%}"
		)
		self.status.set(f"Plant confidence: {prediction['plant_confidence']:.1%}")

	def show_prediction_error(self, error):
		self.busy = False
		self.choose_button.configure(state=tk.NORMAL)
		self.predict_button.configure(state=tk.NORMAL if hasattr(self.state, "model") else tk.DISABLED)
		self.status.set("Prediction failed.")
		messagebox.showerror("Prediction error", error, parent=self.root)


def main():
	root = tk.Tk()
	PlantIdentifierApp(root)
	root.mainloop()


if __name__ == "__main__":
	main()
