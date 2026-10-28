// Draws a table (title, header row, body rows) onto a canvas so a page table can be saved as
// an image with the same download button as the charts.
interface TableImageInput {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: string[][];
}

const SCALE = 2;
const PADDING = 24;
const CELL_PADDING_X = 14;
const ROW_HEIGHT = 36;
const MIN_COLUMN_WIDTH = 90;
const MAX_FIRST_COLUMN_WIDTH = 420;
const FONT_FAMILY = "Inter, 'Segoe UI', Arial, sans-serif";

const fitText = (context: CanvasRenderingContext2D, text: string, maxWidth: number): string => {
  if (context.measureText(text).width <= maxWidth) {
    return text;
  }
  let fitted = text;
  while (fitted.length > 1 && context.measureText(`${fitted}…`).width > maxWidth) {
    fitted = fitted.slice(0, -1);
  }
  return `${fitted}…`;
};

export const renderTableImage = ({ title, subtitle, columns, rows }: TableImageInput): HTMLCanvasElement | null => {
  const measureCanvas = document.createElement('canvas');
  const measure = measureCanvas.getContext('2d');
  if (!measure) {
    return null;
  }

  const widths = columns.map((column, index) => {
    measure.font = `600 13px ${FONT_FAMILY}`;
    let width = measure.measureText(column).width;
    measure.font = `400 14px ${FONT_FAMILY}`;
    for (const row of rows) {
      width = Math.max(width, measure.measureText(row[index] ?? '').width);
    }
    const limit = index === 0 ? MAX_FIRST_COLUMN_WIDTH : Infinity;
    return Math.max(MIN_COLUMN_WIDTH, Math.min(limit, width)) + CELL_PADDING_X * 2;
  });

  const tableWidth = widths.reduce((sum, width) => sum + width, 0);
  measure.font = `700 18px ${FONT_FAMILY}`;
  const titleWidth = measure.measureText(title).width;
  const width = Math.ceil(Math.max(tableWidth, titleWidth) + PADDING * 2);
  const headerTop = PADDING + 28 + (subtitle ? 22 : 0) + 8;
  const height = Math.ceil(headerTop + ROW_HEIGHT * (rows.length + 1) + PADDING);

  const canvas = document.createElement('canvas');
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  const context = canvas.getContext('2d');
  if (!context) {
    return null;
  }
  context.scale(SCALE, SCALE);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.textBaseline = 'middle';

  context.fillStyle = '#0f172a';
  context.font = `700 18px ${FONT_FAMILY}`;
  context.fillText(title, PADDING, PADDING + 10);
  if (subtitle) {
    context.fillStyle = '#64748b';
    context.font = `400 13px ${FONT_FAMILY}`;
    context.fillText(subtitle, PADDING, PADDING + 36);
  }

  const drawRow = (cells: string[], top: number, isHeader: boolean) => {
    let left = PADDING;
    context.font = isHeader ? `600 13px ${FONT_FAMILY}` : `400 14px ${FONT_FAMILY}`;
    context.fillStyle = isHeader ? '#475569' : '#0f172a';
    cells.forEach((cell, index) => {
      context.fillText(fitText(context, cell, widths[index] - CELL_PADDING_X * 2), left + CELL_PADDING_X, top + ROW_HEIGHT / 2);
      left += widths[index];
    });
    context.strokeStyle = isHeader ? '#cbd5e1' : '#e2e8f0';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(PADDING, top + ROW_HEIGHT - 0.5);
    context.lineTo(PADDING + tableWidth, top + ROW_HEIGHT - 0.5);
    context.stroke();
  };

  context.fillStyle = '#f8fafc';
  context.fillRect(PADDING, headerTop, tableWidth, ROW_HEIGHT);
  drawRow(columns, headerTop, true);
  rows.forEach((row, index) => drawRow(row, headerTop + ROW_HEIGHT * (index + 1), false));

  return canvas;
};
