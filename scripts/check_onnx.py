try:
    import onnx
    import onnxslim
    print('ONNX_OK', onnx.__version__)
except Exception as e:
    print('ONNX_MISSING', repr(e))
