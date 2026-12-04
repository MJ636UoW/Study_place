"use client";

import React, { useMemo } from "react";
import { generateQrMatrix } from "@/lib/qr/qrGenerator";

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  fgColor?: string;
  bgColor?: string;
}

export function QrCodeSvg({
  value,
  size = 180,
  className = "",
  fgColor = "#0f172a",
  bgColor = "#ffffff",
}: QrCodeSvgProps) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const n = matrix.length;
  const quiet = 2;
  const viewSize = n + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      className={className}
      role="img"
      aria-label={`QR Code for ${value}`}
      shapeRendering="crispEdges"
    >
      <rect width={viewSize} height={viewSize} fill={bgColor} />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill={fgColor}
            />
          ) : null
        )
      )}
    </svg>
  );
}
