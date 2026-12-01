import { useRef, useState } from 'react';
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { useZoomPan } from '../hooks/useZoomPan';
import { bg } from '../i18n/bg';

interface ImageStageProps {
  blob: Blob;
  name: string;
  onSwipe?: (direction: 1 | -1) => void;
}

/** Full-screen image with pinch-zoom, pan, double-tap and wheel zoom. */
export function ImageStage({ blob, name, onSwipe }: ImageStageProps) {
  const url = useObjectUrl(blob);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const zoom = useZoomPan(stageRef, imgRef, { onSwipe });
  const [broken, setBroken] = useState(false);

  return (
    <>
      <div className="viewer-stage" ref={stageRef}>
        {broken ? (
          <p className="viewer-message">{bg.attachments.imageError}</p>
        ) : (
          url && (
            <img
              ref={imgRef}
              src={url}
              alt={name}
              className="viewer-image"
              draggable={false}
              onError={() => setBroken(true)}
            />
          )
        )}
      </div>
      {!broken && (
        <div className="viewer-zoom">
          <button type="button" className="icon-btn" onClick={() => zoom.zoomBy(1 / 1.5)} aria-label={bg.attachments.zoomOut} title={bg.attachments.zoomOut}>
            <ZoomOut aria-hidden />
          </button>
          <button type="button" className="icon-btn" onClick={() => zoom.reset()} aria-label={bg.attachments.zoomReset} title={bg.attachments.zoomReset}>
            <Maximize aria-hidden />
          </button>
          <button type="button" className="icon-btn" onClick={() => zoom.zoomBy(1.5)} aria-label={bg.attachments.zoomIn} title={bg.attachments.zoomIn}>
            <ZoomIn aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
