# tajweed-v2-int8.onnx

Modèle [HisnLabs Tajweed v2](https://huggingface.co/Hisnlabs/tajweed-v2), licence
[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0), fichier `onnx/model-int8.onnx` non modifié (23 Mo).
Il écrit ce qu'il entend en phonétique coranique. Il tourne dans le navigateur : aucun son n'est envoyé.

`src/coach/words/align.ts` adapte en TypeScript une partie de son moteur de règles `imam.py` (Apache-2.0) :
seulement la qalqala, la ghunna, l'ikhfâ', l'iqlâb et l'idghâm, les règles qui ont donné peu de fausses alertes.
