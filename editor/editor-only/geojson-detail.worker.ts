/// <reference lib="webworker" />
import { prepareGeoJsonDetail, supportsBoundaryDetail, type BoundaryData, type DetailRequest } from "./geojson-detail";

const scope = self as DedicatedWorkerGlobalScope;
const boundaryCache = new Map<string, Promise<BoundaryData | undefined>>();

async function loadBoundaries(dataset: string): Promise<BoundaryData | undefined> {
  const response = await fetch(`/geojson-detail/${dataset}.json`);
  if (!response.ok) return undefined;
  return response.json();
}

scope.onmessage = async ({ data }: MessageEvent<DetailRequest>) => {
  const { dataset, id } = data;
  try {
    if (dataset && supportsBoundaryDetail(dataset) && !boundaryCache.has(dataset)) {
      boundaryCache.set(dataset, loadBoundaries(dataset).catch(() => undefined));
    }
    const boundaries = dataset ? await boundaryCache.get(dataset) : undefined;
    const geometries = await prepareGeoJsonDetail(data, boundaries);
    scope.postMessage({ id, geometries });
  } catch {
    scope.postMessage({ id, geometries: [] });
  }
};
