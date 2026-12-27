"""Ajoute au modèle HisnLabs Tajweed v2 sa sortie tafkhîm / tarqîq, absente du fichier ONNX publié.

Usage : add_tafkhim_head.py onnx/model-int8.onnx model.safetensors public/models/tajweed-v2-int8-tafkhim.onnx
"""
import sys,onnx,numpy as np; from onnx import helper as H,numpy_helper as N,TensorProto as T; from safetensors import safe_open
m=onnx.load(sys.argv[1]); f=safe_open(sys.argv[2],'np'); g=m.graph
src=next(n.output[0] for n in g.node if n.op_type=='LayerNormalization' and n.name.startswith('/layer_norm') or n.output[0]=='/layer_norm/LayerNormalization_output_0')
g.initializer.extend([N.from_array(f.get_tensor('heads.tafkheem_or_taqeeq.weight').T.astype(np.float32).copy(),'taf.w'),N.from_array(f.get_tensor('heads.tafkheem_or_taqeeq.bias').astype(np.float32),'taf.b')])
g.node.extend([H.make_node('MatMul',[src,'taf.w'],['taf.m']),H.make_node('Add',['taf.m','taf.b'],['taf.a']),H.make_node('LogSoftmax',['taf.a'],['tafkhim'],axis=-1)])
g.output.append(H.make_tensor_value_info('tafkhim',T.FLOAT,['batch','frames',4])); onnx.checker.check_model(m); onnx.save(m,sys.argv[3])
