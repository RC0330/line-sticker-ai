import JSZip from "jszip";
import { saveAs } from "file-saver";

const app =
  document.getElementById(
    "app"
  );

app.innerHTML = `

<h1>
LINE貼圖 AI 工作站 PRO
</h1>

<div class="toolbar">

  <input
    type="file"
    id="upload"
    accept="image/*"
  />

  <button id="autoDetect">
    AI偵測貼圖
  </button>

  <button id="addBox">
    新增框
  </button>

  <button id="exportBtn">
    匯出 ZIP
  </button>

  <select id="exportMode">

    <option value="original">
      原始尺寸
    </option>

    <option value="main">
      主貼圖 370x320
    </option>

    <option value="tab">
      Tab 240x240
    </option>

    <option value="chat">
      Chat 96x74
    </option>

  </select>

  <label>
    描邊
  </label>

  <input
    type="range"
    id="strokeSize"
    min="0"
    max="30"
    value="8"
  />

</div>

<p id="status">
等待圖片...
</p>

<canvas
  id="canvas"
  width="1400"
  height="900"
></canvas>

<p>
拖曳移動｜右下角圓點縮放｜Delete刪除
</p>

<div id="results"></div>
`;

const canvas =
  document.getElementById(
    "canvas"
  );

const ctx =
  canvas.getContext("2d");

const upload =
  document.getElementById(
    "upload"
  );

const results =
  document.getElementById(
    "results"
  );

const statusText =
  document.getElementById(
    "status"
  );

const exportMode =
  document.getElementById(
    "exportMode"
  );

const strokeSize =
  document.getElementById(
    "strokeSize"
  );

let image = null;

let cropBoxes = [];

let selected = -1;
let lastTapTime = 0;

let dragging = -1;
let resizing = -1;

let offsetX = 0;
let offsetY = 0;

let startMouseX = 0;
let startMouseY = 0;

let startWidth = 0;
let startHeight = 0;

const handleSize = 32;

// ===== Upload =====

upload.addEventListener(
  "change",
  async (e) => {

    const file =
      e.target.files[0];

    if (!file)
      return;

    const data =
      await readFile(file);

    image =
      await loadImage(data);

    autoDetect();

    draw();

    statusText.innerText =
      "圖片已載入";
  }
);

function readFile(file) {

  return new Promise(
    (resolve) => {

      const reader =
        new FileReader();

      reader.onload =
        () =>
          resolve(
            reader.result
          );

      reader.readAsDataURL(
        file
      );
    }
  );
}

function loadImage(src) {

  return new Promise(
    (resolve) => {

      const img =
        new Image();

      img.onload =
        () => resolve(img);

      img.src = src;
    }
  );
}

// ===== AI 偵測 =====

function autoDetect() {

  if (!image)
    return;

  cropBoxes = [];

  const temp =
    document.createElement(
      "canvas"
    );

  temp.width =
    image.width;

  temp.height =
    image.height;

  const tctx =
    temp.getContext("2d");

  tctx.drawImage(
    image,
    0,
    0
  );

  const imgData =
    tctx.getImageData(
      0,
      0,
      temp.width,
      temp.height
    );

  const data =
    imgData.data;

  const visited =
    new Uint8Array(
      temp.width *
      temp.height
    );

  function getPixel(x, y) {

    const idx =
      (y * temp.width + x) * 4;

    return {

      r: data[idx],
      g: data[idx + 1],
      b: data[idx + 2],
      a: data[idx + 3]
    };
  }

  const bgSamples = [

    getPixel(0, 0),

    getPixel(
      temp.width - 1,
      0
    ),

    getPixel(
      0,
      temp.height - 1
    ),

    getPixel(
      temp.width - 1,
      temp.height - 1
    )
  ];

  function averageColor(arr) {

    let r = 0;
    let g = 0;
    let b = 0;

    arr.forEach(c => {

      r += c.r;
      g += c.g;
      b += c.b;
    });

    return {

      r:
        r / arr.length,

      g:
        g / arr.length,

      b:
        b / arr.length
    };
  }

  const bg =
    averageColor(
      bgSamples
    );

  function colorDiff(c1, c2) {

    return Math.sqrt(

      (c1.r - c2.r) **
      2 +

      (c1.g - c2.g) **
      2 +

      (c1.b - c2.b) **
      2
    );
  }

  function isForeground(x, y) {

    const p =
      getPixel(x, y);

    if (p.a < 20)
      return false;

    const diff =
      colorDiff(p, bg);

    return diff > 35;
  }

  function floodFill(startX, startY) {

    const stack = [
      [startX, startY]
    ];

    let minX = startX;
    let minY = startY;

    let maxX = startX;
    let maxY = startY;

    while (
      stack.length
    ) {

      const [
        x,
        y
      ] = stack.pop();

      if (
        x < 0 ||
        y < 0 ||
        x >= temp.width ||
        y >= temp.height
      ) continue;

      const id =
        y * temp.width + x;

      if (
        visited[id]
      ) continue;

      visited[id] = 1;

      if (
        !isForeground(x, y)
      ) continue;

      minX =
        Math.min(minX, x);

      minY =
        Math.min(minY, y);

      maxX =
        Math.max(maxX, x);

      maxY =
        Math.max(maxY, y);

      stack.push([x + 1, y]);
      stack.push([x - 1, y]);
      stack.push([x, y + 1]);
      stack.push([x, y - 1]);
    }

    return {

      x: minX,
      y: minY,

      width:
        maxX - minX,

      height:
        maxY - minY
    };
  }

  for (
    let y = 0;
    y < temp.height;
    y += 3
  ) {

    for (
      let x = 0;
      x < temp.width;
      x += 3
    ) {

      const id =
        y * temp.width + x;

      if (
        visited[id]
      ) continue;

      if (
        !isForeground(x, y)
      ) continue;

      const box =
        floodFill(x, y);

      if (
        box.width < 60 ||
        box.height < 60
      ) continue;

      const pad = 15;

      cropBoxes.push({

        x:
          ((box.x - pad) /
            image.width) *
          canvas.width,

        y:
          ((box.y - pad) /
            image.height) *
          canvas.height,

        width:
          ((box.width +
            pad * 2) /
            image.width) *
          canvas.width,

        height:
          ((box.height +
            pad * 2) /
            image.height) *
          canvas.height
      });
    }
  }

  statusText.innerText =
    `偵測到 ${cropBoxes.length} 個貼圖`;

  draw();
}

// ===== Draw =====

function draw() {

  ctx.clearRect(
    0,
    0,
    canvas.width,
    canvas.height
  );

  if (!image)
    return;

  ctx.drawImage(
    image,
    0,
    0,
    canvas.width,
    canvas.height
  );

  cropBoxes.forEach(
    (box, index) => {

      ctx.fillStyle =
        "rgba(255,0,0,0.08)";

      ctx.fillRect(
        box.x,
        box.y,
        box.width,
        box.height
      );

      ctx.lineWidth = 3;

      ctx.strokeStyle =
        index === selected
          ? "#00ff88"
          : "#ff0000";

      ctx.strokeRect(
        box.x,
        box.y,
        box.width,
        box.height
      );

      const hx =
        box.x +
        box.width -
        handleSize;

      const hy =
        box.y +
        box.height -
        handleSize;

      ctx.beginPath();

      ctx.arc(
        hx + handleSize / 2,
        hy + handleSize / 2,
        handleSize / 2,
        0,
        Math.PI * 2
      );

      ctx.fillStyle =
        "#ffffff";

      ctx.fill();

      ctx.lineWidth = 2;

      ctx.strokeStyle =
        "#000000";

      ctx.stroke();
    }
  );
}

// ===== 座標換算 =====

function getMousePos(e) {

  const rect =
    canvas.getBoundingClientRect();

  const scaleX =
    canvas.width /
    rect.width;

  const scaleY =
    canvas.height /
    rect.height;

  return {

    x:
      (e.clientX -
        rect.left) *
      scaleX,

    y:
      (e.clientY -
        rect.top) *
      scaleY
  };
}

// ===== Mouse Down =====

function startInteraction(mx, my) {

  for (
    let index =
      cropBoxes.length - 1;
    index >= 0;
    index--
  ) {

    const box =
      cropBoxes[index];

    const hx =
      box.x +
      box.width -
      handleSize;

    const hy =
      box.y +
      box.height -
      handleSize;

    const dx =
      mx -
      (hx + handleSize / 2);

    const dy =
      my -
      (hy + handleSize / 2);

    const distance =
      Math.sqrt(
        dx * dx +
        dy * dy
      );

    // ===== Resize =====

    if (
      distance <
      handleSize
    ) {

      resizing =
        index;

      selected =
        index;

      startMouseX = mx;
      startMouseY = my;

      startWidth =
        box.width;

      startHeight =
        box.height;

      draw();

      return;
    }

    // ===== Drag =====

    const inBox =
      mx > box.x &&
      mx <
        box.x +
        box.width &&
      my > box.y &&
      my <
        box.y +
        box.height;

    const now = Date.now();

    if (
      selected === index &&
      now - lastTapTime < 300
    ) {

      cropBoxes.splice(
        index,
        1
      );

      selected = -1;

      draw();

      return;
    }

lastTapTime = now;
    
    if (inBox) {

      dragging =
        index;

      selected =
        index;

      offsetX =
        mx - box.x;

      offsetY =
        my - box.y;

      draw();

      return;
    }
  }
}

canvas.addEventListener(
  "mousedown",
  (e) => {

    const pos =
      getMousePos(e);

    startInteraction(
      pos.x,
      pos.y
    );
  }
);

// ===== Touch =====

canvas.addEventListener(
  "touchstart",
  (e) => {

    e.preventDefault();

    const touch =
      e.touches[0];

    const pos =
      getMousePos(touch);

    startInteraction(
      pos.x,
      pos.y
    );
  },
  { passive:false }
);

// ===== Move =====

function moveInteraction(mx, my) {

  // ===== Drag =====

  if (dragging !== -1) {

    cropBoxes[
      dragging
    ].x =
      mx - offsetX;

    cropBoxes[
      dragging
    ].y =
      my - offsetY;

    draw();
  }

  // ===== Resize =====

  if (resizing !== -1) {

    const dx =
      mx - startMouseX;

    const dy =
      my - startMouseY;

    cropBoxes[
      resizing
    ].width =
      Math.max(
        50,
        startWidth + dx
      );

    cropBoxes[
      resizing
    ].height =
      Math.max(
        50,
        startHeight + dy
      );

    draw();
  }
}

canvas.addEventListener(
  "mousemove",
  (e) => {

    const pos =
      getMousePos(e);

    moveInteraction(
      pos.x,
      pos.y
    );
  }
);

canvas.addEventListener(
  "touchmove",
  (e) => {

    e.preventDefault();

    const touch =
      e.touches[0];

    const pos =
      getMousePos(touch);

    moveInteraction(
      pos.x,
      pos.y
    );
  },
  { passive:false }
);

// ===== End =====

function endInteraction() {

  dragging = -1;
  resizing = -1;
}

canvas.addEventListener(
  "mouseup",
  endInteraction
);

canvas.addEventListener(
  "mouseleave",
  endInteraction
);

canvas.addEventListener(
  "touchend",
  endInteraction
);

// ===== Delete =====

window.addEventListener(
  "keydown",
  (e) => {

    if (
      e.key === "Delete" &&
      selected !== -1
    ) {

      cropBoxes.splice(
        selected,
        1
      );

      selected = -1;

      draw();
    }
  }
);

// ===== Buttons =====

document
  .getElementById(
    "autoDetect"
  )
  .addEventListener(
    "click",
    autoDetect
  );

document
  .getElementById(
    "addBox"
  )
  .addEventListener(
    "click",
    () => {

      cropBoxes.push({

        x: 100,
        y: 100,

        width: 200,
        height: 200
      });

      draw();
    }
  );

// ===== Export =====

document
  .getElementById(
    "exportBtn"
  )
  .addEventListener(
    "click",
    async () => {

      if (!image)
        return;

      results.innerHTML = "";

      const zip =
        new JSZip();

      for (
        let i = 0;
        i < cropBoxes.length;
        i++
      ) {

        const box =
          cropBoxes[i];

        let width =
          box.width * 4;

        let height =
          box.height * 4;

        if (
          exportMode.value ===
          "main"
        ) {

          width = 370;
          height = 320;
        }

        if (
          exportMode.value ===
          "tab"
        ) {

          width = 240;
          height = 240;
        }

        if (
          exportMode.value ===
          "chat"
        ) {

          width = 96;
          height = 74;
        }

        const out =
          document.createElement(
            "canvas"
          );

        out.width =
          width;

        out.height =
          height;

        const octx =
          out.getContext("2d");

        octx.imageSmoothingEnabled =
          true;

        octx.imageSmoothingQuality =
          "high";

        const sx =
          (box.x /
            canvas.width) *
          image.width;

        const sy =
          (box.y /
            canvas.height) *
          image.height;

        const sw =
          (box.width /
            canvas.width) *
          image.width;

        const sh =
          (box.height /
            canvas.height) *
          image.height;

        const stroke =
          parseInt(
            strokeSize.value
          );

        // ===== 描邊 =====

        octx.save();

        octx.shadowColor =
          "rgba(255,255,255,0.95)";

        octx.shadowBlur =
          stroke * 2.5;

        octx.drawImage(
          image,
          sx,
          sy,
          sw,
          sh,
          0,
          0,
          width,
          height
        );

        octx.restore();

        // ===== 主圖 =====

        octx.drawImage(
          image,
          sx,
          sy,
          sw,
          sh,
          0,
          0,
          width,
          height
        );

        const data =
          out.toDataURL(
            "image/png"
          );

        const preview =
          document.createElement(
            "div"
          );

        preview.className =
          "preview";

        preview.innerHTML = `
          <img src="${data}">
          <p>
            sticker_${i + 1}.png
          </p>
        `;

        results.appendChild(
          preview
        );

        const blob =
          await new Promise(
            (resolve) => {

              out.toBlob(
                resolve,
                "image/png",
                1
              );
            }
          );

        zip.file(
          "sticker_" +
          (i + 1) +
          ".png",
          blob
        );
      }

      const zipBlob =
        await zip.generateAsync({

          type:"blob"
        });

      saveAs(
        zipBlob,
        "line_stickers.zip"
      );
    }
  );

draw();