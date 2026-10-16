import { useRef, type ReactNode } from 'react';
import ChartDownloadButton from './ChartDownloadButton';
import './Access.css';

interface DownloadableChartProps {
  dataset: string;
  children: ReactNode;
}

// Wraps a Chart.js chart and adds a "download as PNG/JPEG" button for accounts allowed to.
const DownloadableChart = ({ dataset, children }: DownloadableChartProps) => {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="downloadable-chart" ref={ref}>
      <div className="downloadable-chart-action">
        <ChartDownloadButton targetRef={ref} dataset={dataset} />
      </div>
      {children}
    </div>
  );
};

export default DownloadableChart;
