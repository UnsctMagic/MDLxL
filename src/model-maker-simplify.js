import { reduceGeosetDensity } from './mesh-density.js';

// At 100 the shape may change by this share of the body's height.
const MOST = .03;

// The points that stay whatever goes: a joint's own ring, whose points follow two bones, and
// points that share a place, which are a seam of the picture or the two lips of a shut mouth.
function keptPoints(piece, groups) {
  const count = piece.Vertices.length/3, kept = new Uint8Array(count), places = new Map();
  for (let v = 0; v < count; v++) {
    if (groups[piece.VertexGroup[v]].length > 1) kept[v] = 1;
    const place = piece.Vertices.subarray(3*v,3*v+3).join(','), other = places.get(place);
    if (other === undefined) places.set(place,v);
    else kept[v] = kept[other] = 1;
  }
  return kept;
}

/** The pieces with fewer triangles: triangles go where the shape barely changes, and `percent`
 * says how much change that is. The edges of a piece, the seams of its picture and the rings of
 * the joints stay, so the pieces still meet and the joints still bend. No point moves. */
export async function simplifyPieces(pieces, groups, percent, height) {
  const maxError = percent/100*MOST*height;
  return Promise.all(pieces.map(async piece => {
    const { Vertices, Normals, TVertices, VertexGroup, Faces } = await reduceGeosetDensity({ Vertices:piece.Vertices,
      Normals:piece.Normals, TVertices:piece.TVertices, VertexGroup:piece.VertexGroup, Groups:groups, Faces:piece.Faces },1,
      { maxError, locks:keptPoints(piece,groups) });
    if (Faces.length === piece.Faces.length) return piece;
    // The body's own point numbers no longer fit the piece.
    return { ...piece, vertices:null, Vertices, Normals, TVertices, VertexGroup, Faces };
  }));
}

export const pieceTriangles = pieces => pieces.reduce((sum,piece) => sum+piece.Faces.length/3,0);
