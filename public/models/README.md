# tajweed-v2-int8.onnx

Modèle [HisnLabs Tajweed v2](https://huggingface.co/Hisnlabs/tajweed-v2), licence
[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0), fichier `onnx/model-int8.onnx` non modifié (23 Mo).
Il écrit ce qu'il entend en phonétique coranique. Il tourne dans le navigateur : aucun son n'est envoyé.

`src/coach/words/align.ts` adapte en TypeScript une partie de son moteur de règles `imam.py` (Apache-2.0). La durée des
madds y est mesurée autrement : comparée aux madds naturels de la même prise. `remarks.ts` sépare ce que le coach affirme
de ce qu'il propose seulement de réécouter.
