import tensorflow as tf


def resize_with_pad(image, image_size):
	return tf.image.resize_with_pad(
		image,
		target_height=image_size[0],
		target_width=image_size[1]
	)
