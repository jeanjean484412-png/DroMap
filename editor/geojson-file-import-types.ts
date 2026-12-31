import type { DromapLoadingBounds } from "@/lib/dromap/workspace-object-loading";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import type {
  DromapGeoJsonFeature,
  DromapGeoJsonPrecisionMode,
} from "@/stores/editor-geojson-layers";

export type GeoJsonWorkerParseRequest = {
  type: "parse";
  file: File;
  loadingBounds: DromapLoadingBounds | null;
  precisionMode: DromapGeoJsonPrecisionMode;
};

export type GeoJsonWorkerProgressMessage = {
  type: "progress";
  bytesRead: number;
  totalBytes: number;
  parsedFeatures: number;
  retainedFeatures: number;
};

export type GeoJsonWorkerCompleteMessage = {
  type: "complete";
  features: DromapGeoJsonFeature[];
  parsedFeatures: number;
  retainedFeatures: number;
  retainedCoordinates: number;
  bounds: WorkspaceBounds | null;
  outsideWorkspaceFeatures: number;
  skippedGeometries: number;
};

export type GeoJsonWorkerErrorCode =
  | "invalid-geojson"
  | "read-error";

export type GeoJsonWorkerErrorMessage = {
  type: "error";
  code: GeoJsonWorkerErrorCode;
  message: string;
};

export type GeoJsonWorkerResponse =
  | GeoJsonWorkerProgressMessage
  | GeoJsonWorkerCompleteMessage
  | GeoJsonWorkerErrorMessage;
