import type { HeatClasses } from '../../utils/heatClasses';
import './HeatMapLegend.css';

interface HeatMapLegendProps {
  title: string;
  classes: HeatClasses | null;
  format: (value: number) => string;
  emptyLabel: string;
}

// Colour classes of a region heat map with the value range each one covers.
const HeatMapLegend = ({ title, classes, format, emptyLabel }: HeatMapLegendProps) => (
  <div className="map-heat-legend">
    <span className="map-heat-legend-title">{title}</span>
    {classes ? (
      <div className="map-heat-legend-scale">
        {classes.steps.map((step) => (
          <div key={step.color} className="map-heat-legend-step">
            <span className="map-heat-legend-swatch" style={{ background: step.color }} />
            <span>{step.from === step.to ? format(step.from) : `${format(step.from)}–${format(step.to)}`}</span>
          </div>
        ))}
      </div>
    ) : (
      <span className="map-heat-legend-empty">{emptyLabel}</span>
    )}
  </div>
);

export default HeatMapLegend;
