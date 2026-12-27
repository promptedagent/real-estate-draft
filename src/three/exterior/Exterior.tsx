import { use, useMemo } from 'react';
import { project } from '../../config/index.ts';
import { exteriorAssets } from '../assets.ts';
import { createSiteMaterials } from '../materials/site.ts';
import { Building } from './Building.tsx';
import { signPlace, splitShade } from './model.ts';
import { Site } from './Site.tsx';
import { buildSite } from './siteGeometry.ts';
import { Surroundings } from './Surroundings.tsx';

export function Exterior() {
  const assets = use(exteriorAssets());
  const { site, materials } = useMemo(() => {
    const model = buildSite(project.brand.gate, signPlace());
    return { site: model, materials: createSiteMaterials(assets, model.lamps) };
  }, [assets]);
  const shade = useMemo(() => splitShade(assets.shade), [assets]);
  return (
    <>
      <Surroundings foliage={materials.countryFoliage} />
      <Site site={site} materials={materials} shade={shade.site} />
      <Building assets={assets} shade={shade} />
    </>
  );
}
