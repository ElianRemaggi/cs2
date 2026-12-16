"""Convierte los pesos oficiales de Real-ESRGAN (RRDBNet ×4) a ONNX con alto y ancho variables.

Uso (en un contenedor descartable con torch y onnx):
  python export-onnx.py RealESRGAN_x4plus_anime_6B.pth 6 salida.onnx
"""
import sys
import torch
from torch import nn
from torch.nn import functional as F


class Dense(nn.Module):
    def __init__(self, nf=64, gc=32):
        super().__init__()
        for i in range(5):
            setattr(self, f"conv{i + 1}", nn.Conv2d(nf + i * gc, gc if i < 4 else nf, 3, 1, 1))

    def forward(self, x):
        feats = [x]
        for i in range(1, 5):
            feats.append(F.leaky_relu(getattr(self, f"conv{i}")(torch.cat(feats, 1)), 0.2))
        return self.conv5(torch.cat(feats, 1)) * 0.2 + x


class RRDB(nn.Module):
    def __init__(self):
        super().__init__()
        self.rdb1, self.rdb2, self.rdb3 = Dense(), Dense(), Dense()

    def forward(self, x):
        return self.rdb3(self.rdb2(self.rdb1(x))) * 0.2 + x


class RRDBNet(nn.Module):
    def __init__(self, blocks):
        super().__init__()
        self.conv_first = nn.Conv2d(3, 64, 3, 1, 1)
        self.body = nn.Sequential(*[RRDB() for _ in range(blocks)])
        for name in ("conv_body", "conv_up1", "conv_up2", "conv_hr"):
            setattr(self, name, nn.Conv2d(64, 64, 3, 1, 1))
        self.conv_last = nn.Conv2d(64, 3, 3, 1, 1)

    def forward(self, x):
        act = lambda t: F.leaky_relu(t, 0.2)
        feat = self.conv_first(x)
        feat = feat + self.conv_body(self.body(feat))
        feat = act(self.conv_up1(F.interpolate(feat, scale_factor=2.0, mode="nearest")))
        feat = act(self.conv_up2(F.interpolate(feat, scale_factor=2.0, mode="nearest")))
        return self.conv_last(act(self.conv_hr(feat)))


src, blocks, dst = sys.argv[1], int(sys.argv[2]), sys.argv[3]
net = RRDBNet(blocks)
net.load_state_dict(torch.load(src, map_location="cpu", weights_only=True)["params_ema"], strict=True)
net.eval()
torch.onnx.export(net, torch.rand(1, 3, 64, 64), dst, opset_version=17, dynamo=False,
                  input_names=["input"], output_names=["output"],
                  dynamic_axes={"input": {2: "h", 3: "w"}, "output": {2: "H", 3: "W"}})
print("ok", dst)

# Opcional: guarda los pesos en 16 bits (la mitad de tamaño) y los pasa a 32 al cargar; el resultado no cambia a la vista
if len(sys.argv) > 4 and sys.argv[4] == "fp16":
    import numpy as np
    import onnx
    from onnx import helper, numpy_helper, TensorProto

    model = onnx.load(dst)
    casts = []
    for init in model.graph.initializer:
        if init.data_type != TensorProto.FLOAT or init.ByteSize() < 1024:
            continue
        name = init.name
        half = numpy_helper.from_array(numpy_helper.to_array(init).astype(np.float16), name + "_fp16")
        init.CopyFrom(half)
        casts.append(helper.make_node("Cast", [name + "_fp16"], [name], to=TensorProto.FLOAT))
    nodes = list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(casts + nodes)
    onnx.checker.check_model(model)
    onnx.save(model, dst)
    print("fp16", dst)
