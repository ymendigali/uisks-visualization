import { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { authApi } from '../../api/services';
import { useAccess } from '../../context/AccessContext';
import './Access.css';

interface ChartDownloadButtonProps {
  // Element that contains the chart's <canvas> (Chart.js renders into one).
  targetRef?: React.RefObject<HTMLElement | null>;
  // For blocks that are not a chart (tables): draws the image to save instead.
  renderCanvas?: () => HTMLCanvasElement | null;
  // Journal name and file name, e.g. "publications-dynamics".
  dataset: string;
}

// Spec §5.2/§6: identified users may save a chart as an image (PNG/JPEG), never its data.
const ChartDownloadButton = ({ targetRef, renderCanvas, dataset }: ChartDownloadButtonProps) => {
  const { can } = useAccess();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  if (!can('download_image')) {
    return null;
  }

  const download = (format: 'png' | 'jpeg') => {
    setIsOpen(false);
    const canvas = renderCanvas ? renderCanvas() : targetRef?.current?.querySelector('canvas');
    if (!canvas) {
      return;
    }
    // JPEG has no transparency: paint a white background under the chart.
    const output = document.createElement('canvas');
    output.width = canvas.width;
    output.height = canvas.height;
    const context = output.getContext('2d');
    if (!context) {
      return;
    }
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, output.width, output.height);
    context.drawImage(canvas, 0, 0);
    const link = document.createElement('a');
    link.href = output.toDataURL(format === 'png' ? 'image/png' : 'image/jpeg', 0.95);
    link.download = `${dataset}-${new Date().toISOString().slice(0, 10)}.${format === 'png' ? 'png' : 'jpg'}`;
    link.click();
    void authApi.logImageDownload(dataset, format).catch(() => undefined);
  };

  return (
    <div className="chart-download" ref={menuRef}>
      <button
        type="button"
        className="chart-download-toggle"
        onClick={() => setIsOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        title={renderCanvas ? 'Скачать таблицу как изображение' : 'Скачать график как изображение'}
      >
        <Download size={15} />
      </button>
      {isOpen && (
        <div className="chart-download-menu" role="menu" onMouseLeave={() => setIsOpen(false)}>
          <button type="button" role="menuitem" onClick={() => download('png')}>
            PNG
          </button>
          <button type="button" role="menuitem" onClick={() => download('jpeg')}>
            JPEG
          </button>
        </div>
      )}
    </div>
  );
};

export default ChartDownloadButton;
