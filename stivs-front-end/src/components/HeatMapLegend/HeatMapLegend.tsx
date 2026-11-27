import type { HeatClasses } from '../../utils/heatClasses';
import './HeatMapLegend.css';

interface HeatMapLegendProps {
  title: string;
  classes: HeatClasses | null;
  format: (value: number) => string;
  emptyLabel: string;
  // Optional extra swatch for regions with no data (e.g. a grey fill), shown after the scale.
  zeroStep?: { color: string; label: string };
  className?: string;
}

// Colour classes of a region heat map with the value range each one covers.
const HeatMapLegend = ({ title, classes, format, emptyLabel, zeroStep, className }: HeatMapLegendProps) => (
  <div className={className ? `map-heat-legend ${className}` : 'map-heat-legend'}>
    <span className="map-heat-legend-title">{title}</span>
    {classes ? (
      <div className="map-heat-legend-scale">
        {classes.steps.map((step) => (
          <div key={step.color} className="map-heat-legend-step">
            <span className="map-heat-legend-swatch" style={{ background: step.color }} />
            <span>{step.from === step.to ? format(step.from) : `${format(step.from)}–${format(step.to)}`}</span>
          </div>
        ))}
        {zeroStep && (
          <div className="map-heat-legend-step map-heat-legend-step--zero">
            <span className="map-heat-legend-swatch" style={{ background: zeroStep.color }} />
            <span>{zeroStep.label}</span>
          </div>
        )}
      </div>
    ) : (
      <span className="map-heat-legend-empty">{emptyLabel}</span>
    )}
  </div>
);

export default HeatMapLegend;
