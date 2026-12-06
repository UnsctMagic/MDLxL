import { portraitFragmentDeclarations, portraitFragmentLight, portraitLightDeclarations, portraitLightCalculation } from './portrait-lighting.js';
import { sampleTrack, sampleGeosetAnimation, unanimatedTrackValue } from '../src/animation.js';
import { previewLighting } from '../src/preview-lighting.js';
import { compensateRibbonWallClock } from './war3-model-patches.js';

/** war3-model 4.0.1 omits geoset RGB and fractional alpha in its mesh shader. */
export function patchWarcraftMeshFragmentShader(source) {
  if (!source.includes('uniform mat3 uTVertexAnim;') || !source.includes('uniform float uWireframe;')) return source;
  const output = source.includes('out vec4 FragColor;') ? 'FragColor' : source.includes('gl_FragColor') ? 'gl_FragColor' : null;
  if (!output) return source;
  const hd = source.includes('uniform vec3 uLightPos;');
  const legacyLighting = hd
    ? `    if (uMdlxlLighting < .5) ${output}.rgb = pow(baseColor.rgb, vec3(1. / gamma));\n`
    : `    if (uMdlxlLighting > .5) ${output}.rgb *= .55 + .45 * max(0., dot(normalize(vNormal), normalize(uMdlxlLightDirection)));\n`;
  // Bone influence tints the Surface grey: pale amber for parts that move with
  // the selected bones, strong amber for the parts those bones move directly.
  const lighting = `    float mdlxlLayerAlpha = ${output}.a;\n    vec3 mdlxlSurfaceColor = vec3(.663, .714, .757);\n    if (uMdlxlInfluenceOn > .5) mdlxlSurfaceColor = mix(mix(uMdlxlGhostColor, uMdlxlFollowColor, clamp(vMdlxlInfluence.y, 0., 1.)), uMdlxlDirectColor, clamp(vMdlxlInfluence.x, 0., 1.));\n    if (uMdlxlSurface > .5) { ${output}.rgb = mdlxlSurfaceColor; ${hd ? 'baseColor.rgb = mdlxlDecodeSRGB(mdlxlSurfaceColor);' : ''} }\n    ${hd ? '' : `if (uMdlxlPortrait > .5) { if (uMdlxlLighting > .5) ${output}.rgb *= ${portraitFragmentLight}; } else `}if (uMdlxlLegacy > .5) {\n${legacyLighting}    } else if (uMdlxlLighting > .5) {
        vec3 inspectionNormal = ${hd ? 'normal' : 'vNormal'};
        inspectionNormal = dot(inspectionNormal, inspectionNormal) > 1.e-12 ? normalize(inspectionNormal) : normalize(uMdlxlViewDirection);
        ${hd ? '// HD normal mapping already accounts for face orientation.' : 'if (!gl_FrontFacing) inspectionNormal = -inspectionNormal;'}
        vec3 inspectionLight = normalize(uMdlxlLightDirection);
        float inspectionDiffuse = max(0., dot(inspectionNormal, inspectionLight));
        vec3 inspectionHalf = normalize(inspectionLight + normalize(uMdlxlViewDirection));
        float inspectionSpecular = inspectionDiffuse > 0. ? pow(max(0., dot(inspectionNormal, inspectionHalf)), max(.0001, uMdlxlPower)) : 0.;
        vec3 inspectionBase = ${hd ? 'baseColor.rgb' : `mdlxlDecodeSRGB(max(${output}.rgb, vec3(0.)))`};
        ${output}.rgb = mdlxlEncodeSRGB(max(inspectionBase * (uMdlxlAmbient + uMdlxlDiffuse * inspectionDiffuse) + uMdlxlSpecular * inspectionSpecular, vec3(0.)));
    }${hd ? ` else { ${output}.rgb = pow(baseColor.rgb, vec3(1. / gamma)); }` : ''}\n`;
  // This renderer uses WebGL2, but upstream SD shaders still use GLSL 100.
  // Upgrade both stages so derivatives are available without a WebGL1 extension.
  const header = source.startsWith('#version 300 es') ? '' : '#version 300 es\nprecision highp float;\nout vec4 mdlxlFragmentColor;\n#define gl_FragColor mdlxlFragmentColor\n';
  if (header) source = source.replace(/\bvarying\b/g, 'in').replace(/\btexture2D\b/g, 'texture').replace(/\btextureCube\b/g, 'texture');
  return header + source.replace('precision mediump float;', 'precision highp float;')
    .replace(/void main\s*\(/, `${hd ? '' : portraitFragmentDeclarations}void main(`)
    .replace(/void main\s*\(/, `vec3 mdlxlDecodeSRGB(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(vec3(.04045), c)); }\nvec3 mdlxlEncodeSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(vec3(.0031308), c)); }\nvoid main(`)
    .replace('uniform float uWireframe;', 'uniform float uWireframe;\nuniform vec4 uMdlvisGeosetTint;\nuniform float uMdlxlLighting;\nuniform vec3 uMdlxlLightDirection;\nuniform float uMdlxlCoverage;\nuniform float uMdlxlSurface;\nuniform vec3 uMdlxlAmbient;\nuniform vec3 uMdlxlDiffuse;\nuniform vec3 uMdlxlSpecular;\nuniform float uMdlxlPower;\nuniform float uMdlxlLegacy;\nuniform vec3 uMdlxlViewDirection;\nuniform float uMdlxlInfluenceOn;\nuniform float uMdlxlGhostAlpha;\nuniform float uMdlxlInfluencePart;\nuniform vec3 uMdlxlGhostColor;\nuniform vec3 uMdlxlDirectColor;\nuniform vec3 uMdlxlFollowColor;\nin vec2 vMdlxlInfluence;')
    .replace(/if \((?:gl_FragColor|FragColor)\[3\] < uDiscardAlphaLevel\) \{\s*discard;\s*}/, `if (uDiscardAlphaLevel > 0. && uMdlxlCoverage > .5) {\n        float edge = max(fwidth(${output}.a), .001);\n        ${output}.a = smoothstep(uDiscardAlphaLevel - edge, uDiscardAlphaLevel + edge, ${output}.a);\n        if (${output}.a <= 0.) discard;\n    } else if (${output}.a < uDiscardAlphaLevel) { discard; }`)
    .replace(/}\s*$/, `${lighting}    ${output} *= uMdlvisGeosetTint;\n    // Ghost passes keep the unaffected half of each face, hot passes the rest,\n    // so the two layers meet without gaps. Blended layers keep their cut-outs.\n    if (uMdlxlInfluenceOn > .5 && ((vMdlxlInfluence.y >= .5) != (uMdlxlInfluencePart > .5) || uMdlxlInfluenceOn > 1.5 && mdlxlLayerAlpha < .1)) discard;\n    // 2 keeps a blended layer's own cut-out; opaque layers may carry junk alpha.\n    if (uMdlxlInfluenceOn > .5) ${output}.a = uMdlvisGeosetTint.a * (uMdlxlInfluenceOn > 1.5 ? mdlxlLayerAlpha : 1.) * mix(uMdlxlGhostAlpha, .82, clamp(vMdlxlInfluence.y, 0., 1.));\n}\n`);
}

/** The upstream SD vertex shader skins positions but leaves normals in bind pose. */
export function patchWarcraftMeshVertexShader(source) {
  const mesh = source.includes('aNormal') && source.includes('uMVMatrix') && source.includes('vTextureCoord');
  if (mesh && !source.startsWith('#version 300 es')) source = '#version 300 es\n' + source.replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, 'out');
  // Every mesh fragment shader reads vMdlxlInfluence, so every mesh vertex shader writes it.
  if (mesh) source = patchBoneInfluenceVertexShader(source);
  if (mesh && source.includes('aSkin')) source = source.replace('mat4 sum;', 'mat4 sum = mat4(0.);');
  if (!source.includes('vNormal = aNormal;')) return source;
  const count = /uNodesMatrices\[(\d+)\]/.exec(source)?.[1] || '256';
  const normal = source.includes('aGroup') ? `vec3 posedNormal = mat3(uNodesMatrices[int(aGroup[0])]) * aNormal;
    if (aGroup[1] < ${count}.) posedNormal += mat3(uNodesMatrices[int(aGroup[1])]) * aNormal;
    if (aGroup[2] < ${count}.) posedNormal += mat3(uNodesMatrices[int(aGroup[2])]) * aNormal;
    if (aGroup[3] < ${count}.) posedNormal += mat3(uNodesMatrices[int(aGroup[3])]) * aNormal;
    vNormal = normalize(posedNormal);` : 'vNormal = normalize(aNormal);';
  return source.replace(/void main\s*\(/, 'uniform vec3 uMdlxlLightDirection;\n' + portraitLightDeclarations + 'void main(')
    .replace('vNormal = aNormal;',normal + portraitLightCalculation);
}

/**
 * Bone influence: x is how much the selected bones move a vertex, y how much
 * it moves with them through their child bones. One texel per node ObjectId
 * keeps the bone matrix uniforms at their full budget: the sampler uses a
 * texture unit, and only the fragment stage decides whether to show the tint.
 */
function patchBoneInfluenceVertexShader(source) {
  if (source.includes('vMdlxlInfluence')) return source;
  const count = /uNodesMatrices\[(\d+)\]/.exec(source)?.[1] || '254';
  const node = slot => `mdlxlNodeInfluence(${slot})`;
  const influence = source.includes('aGroup') ? `vec2 mdlxlInfluence = ${node('aGroup[0]')}; float mdlxlInfluenceCount = 1.;
    for (int i = 1; i < 4; i++) if (aGroup[i] < ${count}.) { mdlxlInfluence += ${node('aGroup[i]')}; mdlxlInfluenceCount += 1.; }
    vMdlxlInfluence = mdlxlInfluence / mdlxlInfluenceCount;`
    : source.includes('aSkin') && source.includes('aBoneWeight') ? `vMdlxlInfluence = ${[0, 1, 2, 3].map(i => `${node(`aSkin[${i}]`)} * aBoneWeight[${i}]`).join(' + ')};`
    : 'vMdlxlInfluence = vec2(0.);';
  return source.replace(/void main\s*\(/, 'uniform sampler2D uMdlxlInfluenceMap;\nout vec2 vMdlxlInfluence;\nvec2 mdlxlNodeInfluence(float node) { int index = int(node + .5); return index >= 0 && index < 256 ? texelFetch(uMdlxlInfluenceMap, ivec2(index, 0), 0).rg : vec2(0.); }\nvoid main(')
    .replace(/}\s*$/, `    ${influence}\n}\n`);
}

// baseRgb: a geoset colour sampled elsewhere (the UV preview's RGB Preview, from the real model's animation).
export function previewGeosetTint(model, geosetIndex, layer, frame, sequenceIndex, globalTime = frame, hideRgb = false, uvWorkingGeoset = false, rgbOverride = null, baseRgb = null) {
  const options = { interval: model.Sequences?.[sequenceIndex]?.Interval, globalSequences: model.GlobalSequences, globalTime };
  const evaluated = sampleGeosetAnimation(model, geosetIndex, frame, sequenceIndex, globalTime), rgb = hideRgb ? [1, 1, 1] : baseRgb || evaluated.color;
  const layerAlpha = sequenceIndex < 0 ? unanimatedTrackValue(layer, 'Alpha', 1)
    : sampleTrack(layer?.Alpha, frame, { ...options, fallback: 1 });
  const visibleLayerAlpha = uvWorkingGeoset && layer?.Alpha?.Keys?.length ? 1 : layerAlpha;
  const alpha = Math.max(0, Math.min(1, (uvWorkingGeoset ? 1 : evaluated.alpha) * visibleLayerAlpha));
  const override = hideRgb ? null : rgbOverride;
  return [...Array.from(rgb, (value, index) => Math.max(0, Math.min(1, override?.[index] ?? value)) * (layer?.FilterMode === 3 ? alpha : 1)), alpha];
}

export function resetPreviewEffects(native) {
  for (const emitter of native.particlesController?.emitters || []) {
    emitter.particles.length = 0; emitter.emission = 0; emitter.squirtFrame = -1;
  }
  for (const emitter of native.ribbonsController?.emitters || []) { emitter.creationTimes.length = 0; emitter.emission = 0; }
}

/**
 * war3-model gives a nonempty Image path precedence over ReplaceableId. Warcraft
 * team textures commonly have both, so restore the ReplaceableId after its
 * standard-layer setup has bound that stale image path.
 */
export function applyReplaceableTextureColor(native, gl, textureID) {
  const texture = native?.model?.Textures?.[textureID];
  const replaceableId = Number(texture?.ReplaceableId);
  if (replaceableId !== 1 && replaceableId !== 2) return false;
  gl.uniform3fv(native.shaderProgramLocations.replaceableColorUniform, native.rendererData.teamColor);
  gl.uniform1f(native.shaderProgramLocations.replaceableTypeUniform, replaceableId);
  return true;
}

/**
 * war3-model keeps one GL texture per image path and sets its wrap from the
 * first texture entry with that path. Each entry has its own WrapWidth and
 * WrapHeight (as in the vertex editor and the Hive viewer), so re-apply the
 * drawn entry's wrap after its texture is bound.
 */
export function applyTextureWrap(native, gl, textureID) {
  const texture = native?.model?.Textures?.[textureID];
  if (!texture?.Image || !native.rendererData?.textures?.[texture.Image]) return false;
  const flags = Number(texture.Flags) || 0;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, flags & 1 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, flags & 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  return true;
}

/** Reforged skin weights do not guarantee Reforged/PBR materials. */
export function isExplicitHdMaterial(material) {
  return /^Shader_HD_/i.test(material?.Shader || '') || (material?.Layers || []).some(layer => layer?.ShaderTypeId > 0);
}

function createSolidTexture(gl, rgba) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

const BONE_INFLUENCE_TEXTURE_UNIT = 8;
const BONE_INFLUENCE_GHOST_ALPHA = .5;
// Default Bone influence colours as 0-1 sRGB, like the Surface grey (Settings → Appearance → Bone influence).
const BONE_INFLUENCE_COLORS = Object.freeze({ ghost: [.663, .714, .757], direct: [.94, .55, .12], follow: [.98, .8, .5] });
const BONE_INFLUENCE_PASSES = ['ghost-depth', 'ghost', 'hot-depth', 'hot'];
// Particles and ribbons draw once per frame, in the last colour pass.
const effectsPass = pass => pass === null || pass === 'blended' || pass === 'hot';

/**
 * war3-model's skinned mesh shaders hold 254 bone matrices (1016 of a chip's vertex uniform vectors) and choose
 * them whenever the chip reports 1024 vectors. Apple's Metal driver reports exactly 1024 and keeps a few for itself,
 * so the shader fails to compile ("too many uniforms") and the Warcraft preview cannot load any model. On such a
 * chip keep the most bone slots that compile; a bone past them is not skinned (only a model with that many nodes
 * notices). Chips with room to spare (Direct3D 11 reports 4096) get the source unchanged and no test compile.
 * compiles(source) answers whether a vertex shader with that source compiles on this context.
 */
export function fitBoneMatrices(gl, source, compiles) {
  const declaration = /uniform mat4 uNodesMatrices\[(\d+)\];/.exec(source);
  if (!declaration) return source;
  const slots = Number(declaration[1]);
  if (gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) >= 4 * slots + 64 || compiles(source)) return source;
  for (let fewer = slots - 1; fewer >= slots - 16 && fewer > 0; fewer--) {
    const fitted = source.replace(declaration[0], `uniform mat4 uNodesMatrices[${fewer}];`);
    if (compiles(fitted)) return fitted;
  }
  return source;
}

/** All hooks belong to this preview's private WebGL context, not global GL. */
export function installWarcraftPreviewAdapter(gl, model, getClock, isUVWorkingGeoset) {
  const original = { shaderSource: gl.shaderSource, bindBuffer: gl.bindBuffer, vertexAttribPointer: gl.vertexAttribPointer, useProgram: gl.useProgram, drawElements: gl.drawElements };
  const compilesVertex = context => source => {
    const probe = context.createShader(context.VERTEX_SHADER);
    original.shaderSource.call(context, probe, source); context.compileShader(probe);
    const compiled = !!context.getShaderParameter(probe, context.COMPILE_STATUS);
    context.deleteShader(probe);
    return compiled;
  };
  gl.shaderSource = function (shader, source) { return original.shaderSource.call(this, shader, fitBoneMatrices(this, patchWarcraftMeshVertexShader(patchWarcraftMeshFragmentShader(source)), compilesVertex(this))); };
  let native, location, lightingLocation, lightDirectionLocation, portraitLocation, coverageLocation, surfaceLocation, lightUniforms, activeProgram, elementBuffer, activeLayer, byIndexBuffer, setLayerProps, setLayerPropsHD, renderRibbons, updateRibbons, setRibbonBuffers, setRibbonLayer, renderParticles, render, findAlpha;
  let neutralNormalTexture, neutralOrmTexture, influenceLocations, influenceTexture, influenceKey;
  const classicSkinnedMaterials = new Set((model.Geosets || []).flatMap(geoset => geoset.SkinWeights?.length && model.Materials?.[geoset.MaterialID]?.Layers?.length && !isExplicitHdMaterial(model.Materials[geoset.MaterialID]) ? [geoset.MaterialID] : []));
  let meshPass = null;
  const layerUVBuffers = [];
  // gl.SAMPLES waits for the GPU; ask once per framebuffer, again only after a framebuffer's attachments change.
  const framebufferSamples = new Map();
  for (const name of ['framebufferRenderbuffer', 'framebufferTexture2D', 'framebufferTextureLayer', 'renderbufferStorage', 'renderbufferStorageMultisample', 'deleteFramebuffer']) {
    original[name] = gl[name];
    gl[name] = function (...args) { framebufferSamples.clear(); return original[name].apply(this, args); };
  }
  const samples = () => {
    const framebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    if (!framebufferSamples.has(framebuffer)) framebufferSamples.set(framebuffer, gl.getParameter(gl.SAMPLES));
    return framebufferSamples.get(framebuffer);
  };
  // A unit war3-model never binds, so the per-bone map survives layer setup.
  const bindBoneInfluence = (context, influence) => {
    influenceTexture ||= context.createTexture();
    context.activeTexture(context.TEXTURE0 + BONE_INFLUENCE_TEXTURE_UNIT);
    context.bindTexture(context.TEXTURE_2D, influenceTexture);
    if (influenceKey !== influence.key) {
      influenceKey = influence.key;
      context.texImage2D(context.TEXTURE_2D, 0, context.RGBA, influence.map.length / 4, 1, 0, context.RGBA, context.UNSIGNED_BYTE, influence.map);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MIN_FILTER, context.NEAREST);
      context.texParameteri(context.TEXTURE_2D, context.TEXTURE_MAG_FILTER, context.NEAREST);
    }
    context.activeTexture(context.TEXTURE0);
    if (influenceLocations.map) context.uniform1i(influenceLocations.map, BONE_INFLUENCE_TEXTURE_UNIT);
    if (influenceLocations.ghost) context.uniform1f(influenceLocations.ghost, influence.opacity ?? BONE_INFLUENCE_GHOST_ALPHA);
    for (const [key, fallback] of Object.entries(BONE_INFLUENCE_COLORS)) if (influenceLocations[key + 'Color']) context.uniform3fv(influenceLocations[key + 'Color'], influence.colors?.[key] || fallback);
  };
  return {
    ready(renderer) {
      native = renderer; gl.shaderSource = original.shaderSource;
      if (isUVWorkingGeoset) {
        // Upstream culls alpha-zero geosets before the layer draw hook runs.
        findAlpha = native.findAlpha;
        native.findAlpha = function (index) { return isUVWorkingGeoset(index) ? 1 : findAlpha.call(this, index); };
      }
      location = gl.getUniformLocation(native.shaderProgram, 'uMdlvisGeosetTint');
      lightingLocation = gl.getUniformLocation(native.shaderProgram, 'uMdlxlLighting');
      lightDirectionLocation = gl.getUniformLocation(native.shaderProgram, 'uMdlxlLightDirection');
      portraitLocation = gl.getUniformLocation(native.shaderProgram, 'uMdlxlPortrait');
      coverageLocation = gl.getUniformLocation(native.shaderProgram, 'uMdlxlCoverage');
      surfaceLocation = gl.getUniformLocation(native.shaderProgram, 'uMdlxlSurface');
      lightUniforms = Object.fromEntries(['Ambient', 'Diffuse', 'Specular', 'Power', 'Legacy', 'ViewDirection'].map(name => [name, gl.getUniformLocation(native.shaderProgram, `uMdlxl${name}`)]));
      if (!location) throw new Error('The Warcraft preview shader is incompatible with geoset color editing.');
      influenceLocations = { on: gl.getUniformLocation(native.shaderProgram, 'uMdlxlInfluenceOn'), map: gl.getUniformLocation(native.shaderProgram, 'uMdlxlInfluenceMap'), ghost: gl.getUniformLocation(native.shaderProgram, 'uMdlxlGhostAlpha'), part: gl.getUniformLocation(native.shaderProgram, 'uMdlxlInfluencePart'), ...Object.fromEntries(['Ghost', 'Direct', 'Follow'].map(name => [name.toLowerCase() + 'Color', gl.getUniformLocation(native.shaderProgram, `uMdlxl${name}Color`)])) };
      byIndexBuffer = new Map(native.indexBuffer.map((buffer, index) => [buffer, index]));
      // MDX 1400+ stores eight uint16 values, but war3-model binds eight bytes.
      // Repack only GPU buffers: retain all authored indices and byte-scale
      // weights in the document, and keep CPU picking/overlays on that data.
      const wideSkinBuffers = new Set();
      for (const [index, geoset] of (model.Geosets || []).entries()) {
        if (!(geoset.SkinWeights instanceof Uint16Array) || !native.skinWeightBuffer?.[index]) continue;
        const buffer = native.skinWeightBuffer[index];
        const data = Float32Array.from(geoset.SkinWeights, (value, slot) => slot % 8 < 4 ? value : value / 255);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        wideSkinBuffers.add(buffer);
      }
      let skinBuffer;
      gl.vertexAttribPointer = function (index, size, type, normalized, stride, offset) {
        if (wideSkinBuffers.has(skinBuffer) && (index === native.shaderProgramLocations.skinAttribute || index === native.shaderProgramLocations.weightAttribute)) {
          return original.vertexAttribPointer.call(this, index, size, this.FLOAT, false, 32, index === native.shaderProgramLocations.weightAttribute ? 16 : 0);
        }
        return original.vertexAttribPointer.call(this, index, size, type, normalized, stride, offset);
      };
      setLayerProps = native.setLayerProps; setLayerPropsHD = native.setLayerPropsHD;
      if (classicSkinnedMaterials.size) {
        // The HD shader needs both maps even when the authored material is a
        // Classic diffuse/glow stack. These private 1x1 maps add no detail.
        neutralNormalTexture = createSolidTexture(gl, [128, 128, 255, 255]);
        // Classic materials have no ORM team-colour mask. Alpha zero keeps
        // their diffuse pixels unchanged by the HD shader's team tint.
        neutralOrmTexture = createSolidTexture(gl, [255, 255, 0, 0]);
      }
      native.setLayerProps = function (layer, textureID) {
        activeLayer = layer;
        const result = setLayerProps.call(this, layer, textureID);
        applyReplaceableTextureColor(this, gl, textureID);
        applyTextureWrap(this, gl, textureID);
        // Additive is ONE + ONE, as in the vertex editor. SRC_COLOR squares
        // the texture/tint and suppresses the soft edges of glow textures.
        if (layer.FilterMode === 3) gl.blendFunc(gl.ONE, gl.ONE);
        return result;
      };
      const setClassicSkinnedLayer = (materialID, layerIndex) => {
        const layer = model.Materials[materialID].Layers[layerIndex];
        native.setLayerProps(layer, native.rendererData.materialLayerTextureID[materialID][layerIndex]);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, neutralNormalTexture);
        gl.uniform1i(native.shaderProgramLocations.normalSamplerUniform, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, neutralOrmTexture);
        gl.uniform1i(native.shaderProgramLocations.ormSamplerUniform, 2);
      };
      native.setLayerPropsHD = function (materialID, layers) {
        activeLayer = layers[0];
        if (classicSkinnedMaterials.has(materialID)) return setClassicSkinnedLayer(materialID, 0);
        return setLayerPropsHD.call(this, materialID, layers);
      };
      // Upstream draws in geoset file order. Finish opaque depth first so a
      // later face cannot paint over an earlier glow. Each mesh layer draws
      // once; original IDs, buffer mappings and within-pass order stay intact.
      render = native.render;
      native.render = function (mvMatrix, pMatrix, options) {
        try {
          // Bone influence shows only the nearest ghost surface, so overlapping
          // faces cannot stack into blotches. The affected parts get their own
          // depth and draw over the ghost, so they still show through the body.
          if (getClock().boneInfluence) {
            for (const pass of BONE_INFLUENCE_PASSES) {
              // The ghost colour pass leaves depth writes off, and clear() obeys that mask.
              if (pass === 'hot-depth') { gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); }
              meshPass = pass; render.call(this, mvMatrix, pMatrix, pass === 'ghost-depth' ? options : { ...options, env: false });
            }
            return;
          }
          meshPass = 'opaque'; render.call(this, mvMatrix, pMatrix, options);
          meshPass = 'blended'; return render.call(this, mvMatrix, pMatrix, { ...options, env: false });
        } finally { meshPass = null; }
      };
      if (native.particlesController) {
        renderParticles = native.particlesController.render;
        native.particlesController.render = function (...args) {
          if (!effectsPass(meshPass)) return;
          return renderParticles.apply(this, args);
        };
      }
      if (native.ribbonsController) {
        // Upstream ribbons use wall-clock birth times; keep their ages on the simulated delta, including pause.
        updateRibbons = compensateRibbonWallClock(native.ribbonsController);
        renderRibbons = native.ribbonsController.render;
        native.ribbonsController.render = function (...args) {
          if (!effectsPass(meshPass)) return;
          const { frame, sequenceIndex, globalTime } = getClock(), replacements = [];
          for (const emitter of this.emitters || []) if (emitter.props.Color?.Keys) {
            const color = emitter.props.Color; replacements.push([emitter.props, color]);
            emitter.props.Color = new Float32Array(sampleTrack(color, frame, { interval: model.Sequences?.[sequenceIndex]?.Interval, globalSequences: model.GlobalSequences, globalTime, fallback: [1, 1, 1] }));
          }
          try { return renderRibbons.apply(this, args); }
          finally { for (const [props, color] of replacements) props.Color = color; }
        };
        // Additive ribbons follow the mesh rule above: ONE + ONE with the colour
        // scaled by the ribbon's Alpha. Upstream's SRC_COLOR + ONE drops Alpha,
        // so the Intensity control had no visible effect on Additive ribbons.
        if (native.ribbonsController.setGeneralBuffers && native.ribbonsController.setLayerProps) {
          let ribbonEmitter = null;
          setRibbonBuffers = native.ribbonsController.setGeneralBuffers;
          setRibbonLayer = native.ribbonsController.setLayerProps;
          native.ribbonsController.setGeneralBuffers = function (emitter) { ribbonEmitter = emitter; return setRibbonBuffers.call(this, emitter); };
          native.ribbonsController.setLayerProps = function (layer, textureID) {
            const result = setRibbonLayer.call(this, layer, textureID), color = ribbonEmitter?.props.Color;
            if (color && this.shaderProgramLocations?.colorUniform) {
              const alpha = Math.max(0, Math.min(1, this.interp.animVectorVal(ribbonEmitter.props.Alpha, 1))), scale = layer.FilterMode === 3 ? alpha : 1;
              gl.uniform4f(this.shaderProgramLocations.colorUniform, color[0] * scale, color[1] * scale, color[2] * scale, alpha);
            }
            if (layer.FilterMode === 3) gl.blendFunc(gl.ONE, gl.ONE);
            return result;
          };
        }
      }
      gl.useProgram = function (program) { activeProgram = program; return original.useProgram.call(this, program); };
      gl.bindBuffer = function (target, buffer) {
        if (target === this.ELEMENT_ARRAY_BUFFER) elementBuffer = buffer;
        if (target === this.ARRAY_BUFFER) skinBuffer = buffer;
        return original.bindBuffer.call(this, target, buffer);
      };
      // The native renderer binds set zero for every layer. MDX CoordId can
      // point at another UV set on the same mesh (e.g. armour plus a glow).
      function drawWithLayerUV(index, coordId, args) {
        const coordinates = coordId > 0 && model.Geosets[index].TVertices[coordId];
        if (!coordinates || coordinates.length !== model.Geosets[index].TVertices[0].length) return original.drawElements.apply(gl, args);
        const sets = layerUVBuffers[index] ||= [];
        const entry = sets[coordId] ||= { buffer: gl.createBuffer() };
        const attr = native.shaderProgramLocations.textureCoordAttribute, previous = skinBuffer;
        gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
        try {
          if (entry.coordinates !== coordinates) {
            gl.bufferData(gl.ARRAY_BUFFER, coordinates, gl.STATIC_DRAW);
            entry.coordinates = coordinates;
          }
          gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
          return original.drawElements.apply(gl, args);
        } finally {
          gl.bindBuffer(gl.ARRAY_BUFFER, native.texCoordBuffer[index]);
          gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, previous);
        }
      }
      gl.drawElements = function (...args) {
        const geosetIndex = activeProgram === native.shaderProgram ? byIndexBuffer.get(elementBuffer) : undefined;
        const drawLayer = () => {
          if (geosetIndex === undefined) return original.drawElements.apply(this, args);
          if (getClock().hiddenGeosets?.has?.(geosetIndex) || Array.isArray(getClock().hiddenGeosets) && getClock().hiddenGeosets.includes(geosetIndex)) return;
          // Bone influence is a see-through Surface View. Additive and modulate
          // effect cards carry no body shape, so they would only cloud it.
          const influence = getClock().boneInfluence, surface = getClock().surface || !!influence;
          if (surface && activeLayer !== model.Materials?.[model.Geosets[geosetIndex].MaterialID]?.Layers?.[0]) return;
          if (influence && (activeLayer?.FilterMode ?? 0) >= 3) return;
          if (surfaceLocation) this.uniform1f(surfaceLocation, surface ? 1 : 0);
          const { frame, sequenceIndex, globalTime, hideRgbGeoset, hideAllRgb, rgbOverride, geosetRgb } = getClock();
          const override = rgbOverride?.geosetIndex === geosetIndex ? rgbOverride.channels : null;
          const tint = previewGeosetTint(model, geosetIndex, activeLayer, frame, sequenceIndex, globalTime,
            hideRgbGeoset === geosetIndex || !!hideAllRgb, isUVWorkingGeoset?.(geosetIndex), override, geosetRgb?.[geosetIndex]);
          if (tint[3] <= 1e-6) return;
          const blended = !!influence || (activeLayer?.FilterMode ?? 0) >= 2 || tint[3] < .999999;
          if (meshPass && !influence && blended !== (meshPass === 'blended')) return;
          // Geoset colours would turn the influence orange yellow or green;
          // only their visibility (alpha) still applies in Bone influence.
          this.uniform4fv(location, influence ? [1, 1, 1, tint[3]] : tint);
          if (influenceLocations.on) this.uniform1f(influenceLocations.on, influence ? activeLayer?.FilterMode === 2 ? 2 : 1 : 0);
          if (influence) bindBoneInfluence(this, influence);
          if (influenceLocations.part) this.uniform1f(influenceLocations.part, meshPass?.startsWith('hot') ? 1 : 0);
          // Surface View is an inspection material: its faces must remain
          // shaded even when the authored texture layer is Unshaded.
          if (lightingLocation) this.uniform1f(lightingLocation, surface || getClock().lighting !== false && !(activeLayer?.Shading & 1) ? 1 : 0);
          // Experimental DNC rig only (2); 1 keeps the verified MiscData light.
          const portraitLight = getClock().portrait ? getClock().portraitLight : null;
          if (portraitLocation) this.uniform1f(portraitLocation, getClock().portrait ? portraitLight ? 2 : 1 : 0);
          if (lightDirectionLocation) this.uniform3fv(lightDirectionLocation, getClock().portrait && getClock().portraitLight?.direction || getClock().lightDirection || [-.65, .55, 1]);
          const lighting = previewLighting(getClock().preferences);
          for (const name of ['Ambient', 'Diffuse', 'Specular']) if (lightUniforms[name]) this.uniform3fv(lightUniforms[name], portraitLight && name !== 'Specular' ? portraitLight[name === 'Ambient' ? 'ambient' : 'color'] : lighting[name.toLowerCase()]);
          if (lightUniforms.Power) this.uniform1f(lightUniforms.Power, lighting.power);
          if (lightUniforms.Legacy) this.uniform1f(lightUniforms.Legacy, lighting.preset === 'legacy' ? 1 : 0);
          if (lightUniforms.ViewDirection) this.uniform3fv(lightUniforms.ViewDirection, getClock().viewDirection || [0, 0, 1]);
          const coverage = !influence && activeLayer?.FilterMode === 1 && samples() > 0;
          if (coverageLocation) this.uniform1f(coverageLocation, coverage ? 1 : 0);
          if (coverage) this.enable(this.SAMPLE_ALPHA_TO_COVERAGE);
          else this.disable(this.SAMPLE_ALPHA_TO_COVERAGE);
          const depthOnly = !!influence && meshPass?.endsWith('-depth');
          if (influence) this.enable(this.DEPTH_TEST);
          if (depthOnly) { this.disable(this.BLEND); this.colorMask(false, false, false, false); this.depthMask(true); }
          else if (influence || tint[3] < .999999 && (activeLayer?.FilterMode ?? 0) <= 1) {
            this.enable(this.BLEND); this.blendFuncSeparate(this.SRC_ALPHA, this.ONE_MINUS_SRC_ALPHA, this.ONE, this.ONE_MINUS_SRC_ALPHA); this.depthMask(false);
          }
          try { return drawWithLayerUV(geosetIndex, activeLayer?.CoordId, args); }
          finally { this.disable(this.SAMPLE_ALPHA_TO_COVERAGE); if (depthOnly) this.colorMask(true, true, true, true); }
        };
        const materialID = geosetIndex === undefined ? undefined : model.Geosets[geosetIndex]?.MaterialID;
        if (!classicSkinnedMaterials.has(materialID)) return drawLayer();
        let result;
        for (let layerIndex = 0; layerIndex < model.Materials[materialID].Layers.length; layerIndex++) {
          setClassicSkinnedLayer(materialID, layerIndex);
          result = drawLayer();
        }
        return result;
      };
    },
    dispose() {
      Object.assign(gl, original);
      if (native && render) native.render = render;
      if (native && findAlpha) native.findAlpha = findAlpha;
      if (native?.particlesController && renderParticles) native.particlesController.render = renderParticles;
      if (native && setLayerProps) native.setLayerProps = setLayerProps;
      if (native && setLayerPropsHD) native.setLayerPropsHD = setLayerPropsHD;
      if (native?.ribbonsController && renderRibbons) native.ribbonsController.render = renderRibbons;
      if (native?.ribbonsController && updateRibbons) native.ribbonsController.update = updateRibbons;
      if (native?.ribbonsController && setRibbonBuffers) native.ribbonsController.setGeneralBuffers = setRibbonBuffers;
      if (native?.ribbonsController && setRibbonLayer) native.ribbonsController.setLayerProps = setRibbonLayer;
      for (const sets of layerUVBuffers) sets?.forEach(entry => gl.deleteBuffer(entry.buffer));
      if (neutralNormalTexture) gl.deleteTexture(neutralNormalTexture);
      if (neutralOrmTexture) gl.deleteTexture(neutralOrmTexture);
      if (influenceTexture) gl.deleteTexture(influenceTexture);
    },
  };
}
