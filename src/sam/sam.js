import { pipeline } from "@xenova/transformers";

let remover = null;

export async function loadSAM() {

  if (remover)
    return remover;

  remover =
    await pipeline(

      "image-segmentation",

      "briaai/RMBG-1.4"
    );

  return remover;
}

export async function runSAM(image) {

  const model =
    await loadSAM();

  const result =
    await model(image);

  return result;
}