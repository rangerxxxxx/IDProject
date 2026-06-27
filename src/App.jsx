import { useEffect, useMemo, useRef, useState } from "react";
import { strToU8, zipSync } from "fflate";
import {
  IconCheck,
  IconCircleNumber1,
  IconCircleNumber2,
  IconCircleNumber3,
  IconCircleNumber4,
  IconDownload,
  IconFileUpload,
  IconHelpCircle,
  IconId,
  IconPrinter,
  IconRefresh,
  IconTrash,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";

const MM_TO_EMU = 36000;
const MM_TO_TWIP = 56.692913;
const TARGET_RATIO = 85.6 / 54;

const CARD_SIZES = {
  standard: { label: "85.6 x 54.0 mm（身份证）", width: 85.6, height: 54 },
  large: { label: "90.0 x 56.7 mm（稍大）", width: 90, height: 56.7 },
  compact: { label: "80.0 x 50.5 mm（紧凑）", width: 80, height: 50.5 },
};

const RADIUS_OPTIONS = [
  { label: "1.5 mm", value: 1.5 },
  { label: "2.5 mm", value: 2.5 },
  { label: "3.5 mm", value: 3.5 },
];

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function sanitizeFileName(value) {
  return value.replace(/[\\/:*?"<>|]/g, "_").slice(0, 50) || "身份证打印稿";
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(",")[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function classifyImage(image) {
  const canvas = document.createElement("canvas");
  const width = 220;
  const height = Math.max(120, Math.round(width / (image.naturalWidth / image.naturalHeight)));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);
  const data = context.getImageData(0, 0, width, height).data;

  let red = 0;
  let gold = 0;
  let skin = 0;
  let bright = 0;
  let sampled = 0;

  for (let index = 0; index < data.length; index += 16) {
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    sampled += 1;
    if (r > 145 && g < 115 && b < 115 && r > g * 1.25) red += 1;
    if (r > 160 && g > 88 && g < 170 && b < 100) gold += 1;
    if (r > 130 && g > 85 && b > 55 && r > b * 1.2 && g > b * 1.05) skin += 1;
    if (r + g + b > 645) bright += 1;
  }

  const emblemScore = red / sampled + gold / sampled * 0.7;
  const portraitScore = skin / sampled + bright / sampled * 0.05;

  if (emblemScore > 0.018 && emblemScore > portraitScore * 0.55) {
    return { side: "back", confidence: Math.min(98, Math.round(76 + emblemScore * 540)) };
  }

  return { side: "front", confidence: Math.min(96, Math.round(72 + portraitScore * 220)) };
}

function roundRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

async function renderCardImage(card, settings) {
  const image = await loadImage(card.src);
  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = Math.round(canvas.width / TARGET_RATIO);
  const context = canvas.getContext("2d");
  const radius = (settings.radius / CARD_SIZES.standard.width) * canvas.width;

  context.clearRect(0, 0, canvas.width, canvas.height);
  roundRect(context, 0, 0, canvas.width, canvas.height, radius);
  context.clip();
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);

  const sourceRatio = image.naturalWidth / image.naturalHeight;
  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  let sourceX = 0;
  let sourceY = 0;
  if (sourceRatio > TARGET_RATIO) {
    sourceWidth = image.naturalHeight * TARGET_RATIO;
    sourceX = (image.naturalWidth - sourceWidth) / 2;
  } else {
    sourceHeight = image.naturalWidth / TARGET_RATIO;
    sourceY = (image.naturalHeight - sourceHeight) / 2;
  }
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);

  if (settings.watermarkEnabled && settings.watermarkText.trim()) {
    context.save();
    context.globalAlpha = settings.watermarkOpacity / 100;
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(-Math.PI / 7);
    context.font = "700 92px Arial, sans-serif";
    context.fillStyle = "#1d4ed8";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(settings.watermarkText.trim(), 0, 0);
    context.restore();
  }

  return canvas.toDataURL("image/png");
}

function buildDocx(frontPng, backPng, settings) {
  const size = CARD_SIZES[settings.cardSize];
  const widthEmu = Math.round(size.width * MM_TO_EMU);
  const heightEmu = Math.round(size.height * MM_TO_EMU);
  const gapTwip = Math.round(10 * MM_TO_TWIP);
  const topOffsetTwip = Math.round(35 * MM_TO_TWIP);

  const drawing = (relationshipId, name) => `
    <w:r>
      <w:drawing>
        <wp:inline distT="0" distB="0" distL="0" distR="0">
          <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
          <wp:docPr id="${relationshipId === "rId1" ? 1 : 2}" name="${name}"/>
          <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:nvPicPr>
                  <pic:cNvPr id="${relationshipId === "rId1" ? 1 : 2}" name="${name}.png"/>
                  <pic:cNvPicPr/>
                </pic:nvPicPr>
                <pic:blipFill>
                  <a:blip r:embed="${relationshipId}"/>
                  <a:stretch><a:fillRect/></a:stretch>
                </pic:blipFill>
                <pic:spPr>
                  <a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm>
                  <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                </pic:spPr>
              </pic:pic>
            </a:graphicData>
          </a:graphic>
        </wp:inline>
      </w:drawing>
    </w:r>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p>
      <w:pPr>
        <w:jc w:val="center"/>
        <w:spacing w:before="${topOffsetTwip}" w:after="${gapTwip}"/>
      </w:pPr>
      ${drawing("rId1", "portrait-side")}
    </w:p>
    <w:p>
      <w:pPr><w:jc w:val="center"/></w:pPr>
      ${drawing("rId2", "emblem-side")}
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="0" w:footer="0" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const files = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`),
    "word/document.xml": strToU8(documentXml),
    "word/_rels/document.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/front.png"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/back.png"/>
</Relationships>`),
    "word/media/front.png": dataUrlToBytes(frontPng),
    "word/media/back.png": dataUrlToBytes(backPng),
  };

  return new Blob([zipSync(files)], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

function EmptyCard({ side }) {
  return (
    <div className="empty-card">
      <IconId size={34} stroke={1.4} />
      <span>{side === "front" ? "人像面" : "国徽面"}</span>
    </div>
  );
}

function IdCardPreview({ card, side, settings }) {
  const label = side === "front" ? "人像面" : "国徽面";

  return (
    <div
      className="id-card-preview"
      style={{
        "--card-radius": `${settings.radius * 2.7}px`,
        "--card-w": `${settings.previewCardWidth}px`,
        "--card-h": `${settings.previewCardWidth / TARGET_RATIO}px`,
      }}
    >
      {card ? (
        <>
          <img src={card.src} alt={`${label}预览`} />
          {settings.watermarkEnabled && settings.watermarkText.trim() ? (
            <span
              className="watermark"
              style={{ opacity: settings.watermarkOpacity / 100 }}
            >
              {settings.watermarkText.trim()}
            </span>
          ) : null}
        </>
      ) : (
        <EmptyCard side={side} />
      )}
    </div>
  );
}

function Step({ number, icon, label, active, done }) {
  return (
    <div className={`step ${active ? "active" : ""} ${done ? "done" : ""}`}>
      <span className="step-icon">{done ? <IconCheck size={16} /> : icon}</span>
      <span>{label}</span>
      {number < 4 ? <span className="step-line" /> : null}
    </div>
  );
}

export function App() {
  const fileInputRef = useRef(null);
  const [cards, setCards] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState("");
  const [zoom, setZoom] = useState(100);
  const [settings, setSettings] = useState({
    watermarkEnabled: true,
    watermarkText: "仅限内部使用",
    watermarkOpacity: 30,
    radius: 2.5,
    cardSize: "standard",
    previewCardWidth: 338,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") !== "1") return;

    setCards([
      {
        id: "demo-front",
        name: "身份证人像面.png",
        size: 0,
        src: "/sample-front.png",
        side: "front",
        confidence: 96,
      },
      {
        id: "demo-back",
        name: "身份证国徽面.png",
        size: 0,
        src: "/sample-back.png",
        side: "back",
        confidence: 94,
      },
    ]);
  }, []);

  const frontCard = useMemo(() => {
    const front = cards.find((card) => card.side === "front");
    return front ?? cards[0] ?? null;
  }, [cards]);

  const backCard = useMemo(() => {
    const back = cards.find((card) => card.side === "back" && card.id !== frontCard?.id);
    return back ?? cards.find((card) => card.id !== frontCard?.id) ?? null;
  }, [cards, frontCard]);

  const hasPair = Boolean(frontCard && backCard);
  const cardSize = CARD_SIZES[settings.cardSize];
  const previewSettings = {
    ...settings,
    previewCardWidth: Math.round(338 * (cardSize.width / CARD_SIZES.standard.width)),
  };

  const sortedCards = useMemo(() => {
    return [...cards].sort((a, b) => {
      const order = { front: 0, back: 1, unknown: 2 };
      return order[a.side] - order[b.side];
    });
  }, [cards]);

  async function handleFiles(files) {
    const selected = Array.from(files).slice(0, 2);
    if (!selected.length) return;
    setIsProcessing(true);

    try {
      const nextCards = [];
      for (const file of selected) {
        const src = await readFileAsDataUrl(file);
        const image = await loadImage(src);
        const result = classifyImage(image);
        nextCards.push({
          id: crypto.randomUUID(),
          name: file.name,
          size: file.size,
          src,
          side: result.side,
          confidence: result.confidence,
        });
      }

      if (nextCards.length === 2 && nextCards[0].side === nextCards[1].side) {
        nextCards[0].side = "front";
        nextCards[1].side = "back";
        nextCards[0].confidence = Math.min(nextCards[0].confidence, 78);
        nextCards[1].confidence = Math.min(nextCards[1].confidence, 78);
      }

      setCards(nextCards);
    } finally {
      setIsProcessing(false);
    }
  }

  function removeCard(id) {
    setCards((current) => current.filter((card) => card.id !== id));
  }

  function swapSides(id) {
    setCards((current) =>
      current.map((card) =>
        card.id === id
          ? {
              ...card,
              side: card.side === "front" ? "back" : "front",
              confidence: Math.max(64, card.confidence - 8),
            }
          : card,
      ),
    );
  }

  async function exportWord() {
    if (!hasPair) return;
    setExportStatus("正在生成 Word...");
    try {
      const [frontPng, backPng] = await Promise.all([
        renderCardImage(frontCard, settings),
        renderCardImage(backCard, settings),
      ]);
      const blob = buildDocx(frontPng, backPng, settings);
      downloadBlob(blob, `${sanitizeFileName("身份证打印稿")}.docx`);
      setExportStatus("Word 已生成，请查看浏览器下载。");
    } catch {
      setExportStatus("生成失败，请更换图片后重试。");
    }
  }

  function updateSetting(key, value) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <IconId size={25} stroke={1.8} />
          </span>
          <div>
            <h1>身份证打印工具</h1>
            <span>工作台</span>
          </div>
        </div>

        <nav className="steps" aria-label="处理进度">
          <Step number={1} label="上传图片" icon={<IconCircleNumber1 size={18} />} done={cards.length > 0} />
          <Step number={2} label="自动识别" icon={<IconCircleNumber2 size={18} />} done={hasPair} />
          <Step number={3} label="排版设置" icon={<IconCircleNumber3 size={18} />} active />
          <Step number={4} label="导出打印" icon={<IconCircleNumber4 size={18} />} />
        </nav>

        <button className="ghost-button" type="button" title="查看帮助" onClick={() => setHelpOpen(true)}>
          <IconHelpCircle size={18} />
          帮助文档
        </button>
      </header>

      <section className="workspace">
        <aside className="settings-panel">
          <section className="panel-section upload-section">
            <div className="section-head">
              <h2>已上传图片 ({cards.length}/2)</h2>
              <button className="text-button" type="button" onClick={() => fileInputRef.current?.click()}>
                <IconRefresh size={16} />
                重新上传
              </button>
            </div>

            {!cards.length ? (
              <button className="upload-drop" type="button" onClick={() => fileInputRef.current?.click()}>
                <IconFileUpload size={24} />
                <span>上传身份证正反面照片</span>
                <small>支持 JPG、PNG，一次选择两张</small>
              </button>
            ) : null}
            <input
              ref={fileInputRef}
              className="visually-hidden"
              type="file"
              accept="image/*"
              multiple
              onChange={(event) => handleFiles(event.target.files)}
            />

            <div className="thumb-list">
              {sortedCards.map((card) => (
                <article className="thumb-row" key={card.id}>
                  <img src={card.src} alt={card.name} />
                  <div className="thumb-copy">
                    <strong>{card.name}</strong>
                    <button type="button" className={`status-pill ${card.side}`} onClick={() => swapSides(card.id)}>
                      已识别：{card.side === "front" ? "人像面" : "国徽面"}
                      <span>{card.confidence}%</span>
                    </button>
                  </div>
                  <button className="icon-button" type="button" onClick={() => removeCard(card.id)} title="删除图片">
                    <IconTrash size={18} />
                  </button>
                </article>
              ))}
              {!cards.length ? (
                <p className="empty-note">上传后会自动判断正反面，也可以点击识别标签手动切换。</p>
              ) : null}
            </div>

            {isProcessing ? <p className="process-note">正在识别和整理图片...</p> : null}
          </section>

          <section className="panel-section">
            <div className="section-head">
              <h2>水印设置</h2>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.watermarkEnabled}
                  onChange={(event) => updateSetting("watermarkEnabled", event.target.checked)}
                />
                <span />
              </label>
            </div>
            <label className="field">
              <span>水印文字</span>
              <input
                value={settings.watermarkText}
                onChange={(event) => updateSetting("watermarkText", event.target.value)}
                disabled={!settings.watermarkEnabled}
              />
            </label>
            <label className="range-field">
              <span>不透明度</span>
              <input
                type="range"
                min="10"
                max="60"
                value={settings.watermarkOpacity}
                onChange={(event) => updateSetting("watermarkOpacity", Number(event.target.value))}
                disabled={!settings.watermarkEnabled}
              />
              <strong>{settings.watermarkOpacity}%</strong>
            </label>
          </section>

          <section className="panel-section">
            <h2>卡片设置</h2>
            <label className="field inline">
              <span>圆角半径</span>
              <select value={settings.radius} onChange={(event) => updateSetting("radius", Number(event.target.value))}>
                {RADIUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field inline">
              <span>卡片尺寸</span>
              <select value={settings.cardSize} onChange={(event) => updateSetting("cardSize", event.target.value)}>
                {Object.entries(CARD_SIZES).map(([key, size]) => (
                  <option key={key} value={key}>
                    {size.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="panel-section">
            <h2>页面设置</h2>
            <label className="field inline">
              <span>纸张大小</span>
              <select value="a4" disabled>
                <option>A4（210 x 297 mm）</option>
              </select>
            </label>
            <div className="layout-choice">
              <button className="selected" type="button">纵向排列</button>
              <button type="button" disabled>横向排列</button>
            </div>
            <p className="hint">人像面在上，国徽面在下；整体位于 A4 中间偏上。</p>
          </section>

          <section className="panel-section output-section">
            <h2>输出</h2>
            <div className="action-row">
              <button className="secondary-action" type="button" onClick={exportWord} disabled={!hasPair}>
                <IconDownload size={20} />
                导出 Word
              </button>
              <button className="primary-action" type="button" onClick={() => window.print()} disabled={!hasPair}>
                <IconPrinter size={20} />
                打印
              </button>
            </div>
            {exportStatus ? <p className="output-status">{exportStatus}</p> : null}
          </section>
        </aside>

        <section className="preview-area" aria-label="A4 纸张预览">
          <div className="sheet-shell" style={{ transform: `scale(${zoom / 100})` }}>
            <div className="a4-sheet">
              <div className="card-stack">
                <IdCardPreview card={frontCard} side="front" settings={previewSettings} />
                <IdCardPreview card={backCard} side="back" settings={previewSettings} />
              </div>
            </div>
          </div>

          <div className="preview-controls">
            <button className="icon-button" type="button" onClick={() => setZoom((value) => Math.max(70, value - 10))}>
              <IconZoomOut size={18} />
            </button>
            <span>{zoom}%</span>
            <button className="icon-button" type="button" onClick={() => setZoom((value) => Math.min(130, value + 10))}>
              <IconZoomIn size={18} />
            </button>
            <span className="divider" />
            <button type="button" disabled>上一页</button>
            <strong>1 / 1</strong>
            <button type="button" disabled>下一页</button>
            <span className="divider" />
            <button type="button" onClick={() => setZoom(100)}>适应页面</button>
          </div>
        </section>
      </section>

      <div className="print-root">
        <div className="print-sheet">
          <div
            className="print-stack"
            style={{
              "--print-card-width": `${cardSize.width}mm`,
              "--print-card-height": `${cardSize.height}mm`,
              "--print-card-radius": `${settings.radius}mm`,
            }}
          >
            <IdCardPreview card={frontCard} side="front" settings={previewSettings} />
            <IdCardPreview card={backCard} side="back" settings={previewSettings} />
          </div>
        </div>
      </div>

      {helpOpen ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setHelpOpen(false)}>
          <section
            className="help-modal"
            role="dialog"
            aria-modal="true"
            aria-label="帮助文档"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="section-head">
              <h2>帮助文档</h2>
              <button className="icon-button" type="button" onClick={() => setHelpOpen(false)} title="关闭">
                ×
              </button>
            </div>
            <ol>
              <li>一次上传两张身份证照片，系统会根据头像与国徽颜色特征自动排序。</li>
              <li>如果识别结果不对，点击缩略图下方的识别标签即可切换正反面。</li>
              <li>调整水印、圆角和尺寸后，右侧 A4 预览会同步更新。</li>
              <li>导出的 Word 文件会把当前裁剪和水印处理后的图片嵌入一页 A4。</li>
            </ol>
            <button className="primary-action modal-action" type="button" onClick={() => setHelpOpen(false)}>
              知道了
            </button>
          </section>
        </div>
      ) : null}
    </main>
  );
}
