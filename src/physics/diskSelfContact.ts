import { BufferAttribute, BufferGeometry, Matrix4 } from 'three'
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh'

// Default contact response: surfaces stay this far apart (in model radii) and each step
// restores this fraction of any shortfall.
export const CONTACT_DEFAULTS = { distance: 0.012, strength: 0.85 }
// Separate response for the growth field. Contacts blend toward it by the largest field weight involved.
export type ContactSettings = { distance: number; strength: number; field: ArrayLike<number> }

type Point = [number, number, number]
const at3 = (P: ArrayLike<number>, v: number): Point => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]
const minus = (p: Point, q: Point): Point => [p[0] - q[0], p[1] - q[1], p[2] - q[2]]
const cross = (p: Point, q: Point): Point => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
const dot = (p: Point, q: Point) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]

// The searches below find exactly what three-mesh-bvh's shapecast and bvhcast found on the same tree: the same faces
// and edges, met in the same order, measured with the same arithmetic. They walk the tree's node buffer directly, with
// plain numbers instead of a Box3 and a callback for every node, so a step gives bit-identical shapes, only sooner.
export function createDiskSelfContact(positions: Float32Array, indices: Uint32Array, rest?: Float32Array) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  const collisionIndices = indices.slice()
  geometry.setIndex(new BufferAttribute(collisionIndices, 1))
  const tree = new MeshBVH(geometry, { maxLeafTris: 4 })
  const identity = new Matrix4()
  const vertexCount = positions.length / 3
  const faceCount = collisionIndices.length / 3

  // The tree as arrays, one entry per node. Node k's left child is k + 1; its right child is nodeRight[k], or -1 when
  // k is a leaf holding triangles nodeStart[k] up to nodeEnd[k] in collisionIndices, which the tree has sorted so that
  // every node's triangles are contiguous.
  const roots = (tree as unknown as { _roots: ArrayBuffer[] })._roots
  if (roots.length !== 1) throw new Error('Self-contact expects a tree with one root.')
  const nodeWords = new Uint32Array(roots[0]), nodeHalves = new Uint16Array(roots[0])
  const nodeCount = nodeWords.length / 8
  const nodeRight = new Int32Array(nodeCount), nodeStart = new Int32Array(nodeCount), nodeEnd = new Int32Array(nodeCount)
  for (let k = 0; k < nodeCount; k++) {
    if (nodeHalves[k * 16 + 15] === 0xffff) {
      nodeRight[k] = -1
      nodeStart[k] = nodeWords[k * 8 + 6]
      nodeEnd[k] = nodeStart[k] + nodeHalves[k * 16 + 14]
    } else {
      nodeRight[k] = nodeWords[k * 8 + 6] / 8
    }
  }
  // Each node's box: min x, y, z, then max x, y, z. A leaf's box is the smallest around its triangles' corners, as
  // three-mesh-bvh's refit makes it; an inner box holds its children's, so a leaf is reached exactly when its own box
  // meets the query, as before. Every box value is one of the float32 coordinates, so float32 arrays hold them exactly.
  const bounds = new Float32Array(nodeCount * 6)
  // Each face's box too, in the tree's triangle order, for the cheap tests in the searches and the crossing check.
  const faceBounds = new Float32Array(faceCount * 6)
  // The faces around each vertex, in the tree's order.
  const vertexFaceStart = new Int32Array(vertexCount + 1)
  for (let i = 0; i < collisionIndices.length; i++) vertexFaceStart[collisionIndices[i] + 1]++
  for (let v = 0; v < vertexCount; v++) vertexFaceStart[v + 1] += vertexFaceStart[v]
  const vertexFaces = new Int32Array(collisionIndices.length)
  {
    const fill = vertexFaceStart.slice(0, vertexCount)
    for (let i = 0; i < collisionIndices.length; i++) vertexFaces[fill[collisionIndices[i]]++] = (i - i % 3) / 3
  }
  // The points at the last refit, bit for bit. When only a few have moved since, as after contact corrections, only the
  // boxes around them are made again: a box is its least and greatest coordinates, so it comes out the same.
  const positionBits = new Uint32Array(positions.buffer, positions.byteOffset, positions.length)
  let refitBits: Uint32Array | null = null
  const nodeParent = new Int32Array(nodeCount).fill(-1)
  for (let k = 0; k < nodeCount; k++) if (nodeRight[k] >= 0) { nodeParent[k + 1] = k; nodeParent[nodeRight[k]] = k }
  const nodeStale = new Uint8Array(nodeCount), faceStale = new Uint8Array(faceCount)
  // The leaves a partial refit has made again since the near lists were last made or patched (see patchNear), and
  // whether only those can differ from the lists' boxes: false after a full refit, until the lists are made again.
  const pendingLeaf = new Uint8Array(nodeCount), pendingLeaves = new Int32Array(nodeCount)
  let pendingCount = 0, nearPatchable = false
  const movedPoints = new Int32Array(Math.max(1, vertexCount >> 4))
  function refit() {
    nearFresh = false
    if (refitBits) {
      let count = 0
      for (let v = 0, p = 0; v < vertexCount; v++, p += 3) {
        if (positionBits[p] === refitBits[p] && positionBits[p + 1] === refitBits[p + 1] && positionBits[p + 2] === refitBits[p + 2]) continue
        if (count === movedPoints.length) { count = -1; break }
        movedPoints[count++] = v
      }
      if (count >= 0) {
        refitAround(count)
        return
      }
    }
    fullRefit()
    if (!refitBits) refitBits = new Uint32Array(positionBits.length)
    refitBits.set(positionBits)
  }
  // A face's box, its least and greatest corner coordinates. Math.min and Math.max run without branches. They differ
  // from the old if form (x < low) only for a NaN corner, which the if form passes over, and for the sign of a zero,
  // which no test of a box can tell: boxes are only compared, or have a margin or reach added. So a face with a NaN
  // corner (its least coordinates add up to NaN) is made again the old way, by faceBoxSkippingNaN.
  function faceBox(f: number) {
    const pos = positions, i = f * 3
    const a = collisionIndices[i] * 3, b = collisionIndices[i + 1] * 3, c = collisionIndices[i + 2] * 3
    const o = f * 6
    const lowX = Math.min(Math.min(pos[a], pos[b]), pos[c]), lowY = Math.min(Math.min(pos[a + 1], pos[b + 1]), pos[c + 1])
    const lowZ = Math.min(Math.min(pos[a + 2], pos[b + 2]), pos[c + 2]), sum = lowX + lowY + lowZ
    if (sum !== sum) { faceBoxSkippingNaN(pos, a, b, c, faceBounds, o); return }
    faceBounds[o] = lowX; faceBounds[o + 1] = lowY; faceBounds[o + 2] = lowZ
    faceBounds[o + 3] = Math.max(Math.max(pos[a], pos[b]), pos[c])
    faceBounds[o + 4] = Math.max(Math.max(pos[a + 1], pos[b + 1]), pos[c + 1])
    faceBounds[o + 5] = Math.max(Math.max(pos[a + 2], pos[b + 2]), pos[c + 2])
  }
  function refitAround(count: number) {
    for (let i = 0; i < count; i++) {
      const v = movedPoints[i], p = v * 3
      refitBits![p] = positionBits[p]; refitBits![p + 1] = positionBits[p + 1]; refitBits![p + 2] = positionBits[p + 2]
      for (let n = vertexFaceStart[v]; n < vertexFaceStart[v + 1]; n++) faceStale[vertexFaces[n]] = 1
    }
    for (let i = 0; i < count; i++) {
      const v = movedPoints[i]
      for (let n = vertexFaceStart[v]; n < vertexFaceStart[v + 1]; n++) {
        const f = vertexFaces[n]
        if (!faceStale[f]) continue
        faceStale[f] = 0
        faceBox(f)
        nodeStale[faceLeaf[f]] = 1
      }
    }
    // Children come after their parent in node order, so going backwards makes each box after the boxes inside it.
    for (let k = nodeCount - 1; k >= 0; k--) {
      if (!nodeStale[k]) continue
      nodeStale[k] = 0
      const o = k * 6, right = nodeRight[k]
      if (right < 0) {
        if (!pendingLeaf[k]) { pendingLeaf[k] = 1; pendingLeaves[pendingCount++] = k }
        // Face boxes are never NaN (see faceBox), so Math.min and Math.max join them as the if form did.
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
        for (let f = nodeStart[k], end = nodeEnd[k]; f < end; f++) {
          const b = f * 6
          minX = Math.min(minX, faceBounds[b]); minY = Math.min(minY, faceBounds[b + 1]); minZ = Math.min(minZ, faceBounds[b + 2])
          maxX = Math.max(maxX, faceBounds[b + 3]); maxY = Math.max(maxY, faceBounds[b + 4]); maxZ = Math.max(maxZ, faceBounds[b + 5])
        }
        bounds[o] = minX; bounds[o + 1] = minY; bounds[o + 2] = minZ
        bounds[o + 3] = maxX; bounds[o + 4] = maxY; bounds[o + 5] = maxZ
      } else {
        const l = o + 6, r = right * 6
        for (let axis = 0; axis < 3; axis++) {
          bounds[o + axis] = Math.min(bounds[l + axis], bounds[r + axis])
          bounds[o + axis + 3] = Math.max(bounds[l + axis + 3], bounds[r + axis + 3])
        }
      }
      if (k > 0) nodeStale[nodeParent[k]] = 1
    }
  }
  function fullRefit() {
    nearPatchable = false
    const pos = positions, corner = collisionIndices, faces = faceBounds, boxes = bounds
    for (let k = nodeCount - 1; k >= 0; k--) {
      const o = k * 6, right = nodeRight[k]
      if (right < 0) {
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
        for (let f = nodeStart[k], end = nodeEnd[k]; f < end; f++) {
          // faceBox, written out here.
          const i = f * 3, a = corner[i] * 3, b = corner[i + 1] * 3, c = corner[i + 2] * 3, q = f * 6
          const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b], by = pos[b + 1], bz = pos[b + 2]
          const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2]
          let lowX = Math.min(Math.min(ax, bx), cx), lowY = Math.min(Math.min(ay, by), cy), lowZ = Math.min(Math.min(az, bz), cz)
          let highX = Math.max(Math.max(ax, bx), cx), highY = Math.max(Math.max(ay, by), cy), highZ = Math.max(Math.max(az, bz), cz)
          const sum = lowX + lowY + lowZ
          if (sum !== sum) {
            faceBoxSkippingNaN(pos, a, b, c, faces, q)
            lowX = faces[q]; lowY = faces[q + 1]; lowZ = faces[q + 2]; highX = faces[q + 3]; highY = faces[q + 4]; highZ = faces[q + 5]
          } else {
            faces[q] = lowX; faces[q + 1] = lowY; faces[q + 2] = lowZ
            faces[q + 3] = highX; faces[q + 4] = highY; faces[q + 5] = highZ
          }
          minX = Math.min(minX, lowX); minY = Math.min(minY, lowY); minZ = Math.min(minZ, lowZ)
          maxX = Math.max(maxX, highX); maxY = Math.max(maxY, highY); maxZ = Math.max(maxZ, highZ)
        }
        boxes[o] = minX; boxes[o + 1] = minY; boxes[o + 2] = minZ
        boxes[o + 3] = maxX; boxes[o + 4] = maxY; boxes[o + 5] = maxZ
      } else {
        const l = o + 6, r = right * 6
        for (let axis = 0; axis < 3; axis++) {
          boxes[o + axis] = Math.min(boxes[l + axis], boxes[r + axis])
          boxes[o + axis + 3] = Math.max(boxes[l + axis + 3], boxes[r + axis + 3])
        }
      }
    }
  }


  // The leaves whose boxes meet a query box, in the order shapecast visited them: depth first, left child first. The
  // root isn't tested, as shapecast doesn't test it. The test is Box3.intersectsBox's, with the same comparisons.
  const leaves = new Int32Array(nodeCount), stack = new Int32Array(nodeCount + 1)
  function leavesMeeting(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    if (nodeRight[0] < 0) { leaves[0] = 0; return 1 }
    let count = 0, top = 0
    stack[top++] = 0
    while (top > 0) {
      const k = stack[--top], right = nodeRight[k]
      if (right < 0) { leaves[count++] = k; continue }
      let o = right * 6
      if (x1 >= bounds[o] && x0 <= bounds[o + 3] && y1 >= bounds[o + 1] && y0 <= bounds[o + 4] && z1 >= bounds[o + 2] && z0 <= bounds[o + 5]) stack[top++] = right
      o = (k + 1) * 6
      if (x1 >= bounds[o] && x0 <= bounds[o + 3] && y1 >= bounds[o + 1] && y0 <= bounds[o + 4] && z1 >= bounds[o + 2] && z0 <= bounds[o + 5]) stack[top++] = k + 1
    }
    return count
  }

  // Leaves near each leaf: every leaf whose box comes within clearance (and the edge search's margin) of its box on each
  // axis. A query from a vertex or edge of a face in leaf L lies inside L's box grown by that much, rounded the same
  // way, so every leaf it meets is in L's list; each query tests only those boxes, and so meets the same leaves as a
  // walk from the root, since a leaf's box lies inside every box above it. All the lists come from one pass that
  // crosses the tree with itself, after each refit when first needed. The reach is a millionth wider again, far above
  // any rounding, so no leaf is left out: rounding a coordinate plus the reach is off by at most a part in 2^52 of it,
  // which passes a millionth of the reach only for coordinates over about 4.5 × 10^9 times the reach, and there float32
  // coordinates lie over 200 times the reach apart, so a box side plus the reach is never within rounding of another box
  // side. Each list holds the leaves from L on first
  // (nearUpper of them), then the leaves before L, each part in the order the pass found them: no reader depends on
  // that order (the vertex search breaks ties by face, the edge search by key, and the crossing check only asks whether
  // any pair crosses).
  const rootLeaf = nodeRight[0] < 0
  const nearStart = new Int32Array(nodeCount), nearCount = new Int32Array(nodeCount), nearUpper = new Int32Array(nodeCount)
  let nearList = new Int32Array(1024), nearFresh = false, nearReach = 0
  // Where the points were when the lists were made, for the crossing check to reuse them (null before any).
  let nearAt: Float32Array | null = null
  let pairFirst = new Int32Array(1024), pairSecond = new Int32Array(1024), nearStack = new Int32Array(256)
  const nearSlots = new Int32Array(nodeCount), lowerSlots = new Int32Array(nodeCount)
  const nodeExtent = new Float64Array(nodeCount)
  function buildNear() {
    const reach = (clearance + clearance * 1e-3) * (1 + 1e-6)
    // Each node's size along the three axes added up, to choose which of two nodes to split.
    const box = bounds
    for (let k = 0, o = 0; k < nodeCount; k++, o += 6) nodeExtent[k] = box[o + 3] - box[o] + box[o + 4] - box[o + 1] + box[o + 5] - box[o + 2]
    // Plain loops with the stack and pair arrays grown in place: helpers that changed these counters would make V8
    // keep them on the heap. Two nodes are near unless their boxes are apart by more than the reach on some axis.
    let count = 0, top = 0
    nearStack[top++] = 0
    nearStack[top++] = 0
    while (top > 0) {
      const b = nearStack[--top], a = nearStack[--top]
      const rightA = nodeRight[a], rightB = nodeRight[b]
      if (top + 6 > nearStack.length) { const grown = new Int32Array(nearStack.length * 2); grown.set(nearStack); nearStack = grown }
      if (count + 2 > pairFirst.length) {
        const first = new Int32Array(pairFirst.length * 2), second = new Int32Array(pairFirst.length * 2)
        first.set(pairFirst); second.set(pairSecond)
        pairFirst = first; pairSecond = second
      }
      if (a === b) {
        if (rightA < 0) { pairFirst[count] = a; pairSecond[count++] = a; continue }
        const l = (a + 1) * 6, r = rightA * 6
        nearStack[top++] = a + 1; nearStack[top++] = a + 1
        nearStack[top++] = rightA; nearStack[top++] = rightA
        if (!(+(box[l] > box[r + 3] + reach) | +(box[r] > box[l + 3] + reach) | +(box[l + 1] > box[r + 4] + reach)
          | +(box[r + 1] > box[l + 4] + reach) | +(box[l + 2] > box[r + 5] + reach) | +(box[r + 2] > box[l + 5] + reach))) {
          nearStack[top++] = a + 1; nearStack[top++] = rightA
        }
        continue
      }
      if (rightA < 0 && rightB < 0) {
        pairFirst[count] = a; pairSecond[count++] = b
        pairFirst[count] = b; pairSecond[count++] = a
        continue
      }
      // Split the larger node: its two children each against the other node.
      let keep: number, left: number, right: number
      if (rightA >= 0 && (rightB < 0 || nodeExtent[a] >= nodeExtent[b])) { keep = b; left = a + 1; right = rightA }
      else { keep = a; left = b + 1; right = rightB }
      const o = keep * 6, l = left * 6, r = right * 6
      if (!(+(box[l] > box[o + 3] + reach) | +(box[o] > box[l + 3] + reach) | +(box[l + 1] > box[o + 4] + reach)
        | +(box[o + 1] > box[l + 4] + reach) | +(box[l + 2] > box[o + 5] + reach) | +(box[o + 2] > box[l + 5] + reach))) {
        if (keep === b) { nearStack[top++] = left; nearStack[top++] = b } else { nearStack[top++] = a; nearStack[top++] = left }
      }
      if (!(+(box[r] > box[o + 3] + reach) | +(box[o] > box[r + 3] + reach) | +(box[r + 1] > box[o + 4] + reach)
        | +(box[o + 1] > box[r + 4] + reach) | +(box[r + 2] > box[o + 5] + reach) | +(box[o + 2] > box[r + 5] + reach))) {
        if (keep === b) { nearStack[top++] = right; nearStack[top++] = b } else { nearStack[top++] = a; nearStack[top++] = right }
      }
    }
    // Group the pairs by their first leaf with one counting sort, each group's leaves from the first one on ahead of
    // the leaves before it.
    if (nearList.length < count) nearList = new Int32Array(Math.max(count, nearList.length * 2))
    nearCount.fill(0)
    nearUpper.fill(0)
    for (let i = 0; i < count; i++) {
      const a = pairFirst[i]
      nearCount[a]++
      if (pairSecond[i] >= a) nearUpper[a]++
    }
    const upperSlots = nearSlots
    for (let k = 0, at = 0; k < nodeCount; k++) {
      nearStart[k] = upperSlots[k] = at
      lowerSlots[k] = at + nearUpper[k]
      at += nearCount[k]
    }
    for (let i = 0; i < count; i++) {
      const a = pairFirst[i], b = pairSecond[i]
      if (b >= a) nearList[upperSlots[a]++] = b
      else nearList[lowerSlots[a]++] = b
    }
    nearUsed = count
    for (let i = 0; i < pendingCount; i++) pendingLeaf[pendingLeaves[i]] = 0
    pendingCount = 0
    nearPatchable = true
    nearFresh = true
    nearReach = reach
    if (!nearAt) nearAt = new Float32Array(positions.length)
    nearAt.set(positions)
  }
  // After a partial refit, as after contact corrections, only the leaves it made again can have new near leaves. Each
  // is tested again against the tree from the root with buildNear's own test, and any near leaf its list lacks is added
  // to both lists (the lists stay symmetric, so a leaf missing from one is missing from the other). A leaf in a list
  // that is no longer near is passed over by every reader's own box test, as in any list. So the patched lists hold
  // every leaf a list made now would hold, at a small part of the cost when few leaves moved. A list that gains leaves
  // is copied, with them, to the end of the array.
  let nearUsed = 0, patchStamp = 0, extraFirst = new Int32Array(256), extraSecond = new Int32Array(256)
  const patchStack = new Int32Array(nodeCount + 1), patchSeen = new Int32Array(nodeCount)
  const extraUpper = new Int32Array(nodeCount), extraTotal = new Int32Array(nodeCount), extraAt = new Int32Array(nodeCount)
  function patchNear() {
    const box = bounds, reach = nearReach, list = nearList
    let extras = 0
    for (let i = 0; i < pendingCount; i++) {
      const leaf = pendingLeaves[i], o = leaf * 6
      // 2 marks a leaf already tested again: any pair with it was found then, so it isn't added twice.
      pendingLeaf[leaf] = 2
      if (++patchStamp === 0x7fffffff) { patchSeen.fill(0); patchStamp = 1 }
      for (let n = nearStart[leaf], end = n + nearCount[leaf]; n < end; n++) patchSeen[list[n]] = patchStamp
      let top = 0
      patchStack[top++] = 0
      while (top > 0) {
        const k = patchStack[--top], q = k * 6
        if (+(box[q] > box[o + 3] + reach) | +(box[o] > box[q + 3] + reach) | +(box[q + 1] > box[o + 4] + reach)
          | +(box[o + 1] > box[q + 4] + reach) | +(box[q + 2] > box[o + 5] + reach) | +(box[o + 2] > box[q + 5] + reach)) continue
        const right = nodeRight[k]
        if (right >= 0) { patchStack[top++] = right; patchStack[top++] = k + 1; continue }
        if (patchSeen[k] === patchStamp || pendingLeaf[k] === 2) continue
        if (extras + 2 > extraFirst.length) {
          const first = new Int32Array(extraFirst.length * 2), second = new Int32Array(extraFirst.length * 2)
          first.set(extraFirst); second.set(extraSecond)
          extraFirst = first; extraSecond = second
        }
        extraFirst[extras] = leaf; extraSecond[extras++] = k
        extraFirst[extras] = k; extraSecond[extras++] = leaf
      }
    }
    for (let i = 0; i < pendingCount; i++) pendingLeaf[pendingLeaves[i]] = 0
    pendingCount = 0
    if (extras) {
      // Room for every list that grows, then each copied to the end with its new leaves: the leaves from it on first.
      let end = nearUsed
      for (let i = 0; i < extras; i++) {
        const a = extraFirst[i]
        if (!extraTotal[a]) end += nearCount[a]
        end++
        extraTotal[a]++
        if (extraSecond[i] >= a) extraUpper[a]++
      }
      if (end > nearList.length) {
        const grown = new Int32Array(Math.max(end, nearList.length * 2))
        grown.set(nearList.subarray(0, nearUsed))
        nearList = grown
      }
      const out = nearList
      for (let i = 0; i < extras; i++) {
        const a = extraFirst[i]
        if (extraAt[a]) continue
        const start = nearUsed, upper = nearUpper[a], lower = nearCount[a] - upper, from = nearStart[a]
        out.copyWithin(start, from, from + upper)
        out.copyWithin(start + upper + extraUpper[a], from + upper, from + upper + lower)
        // Where this leaf's next new leaf goes, from it on and before it; 1 is added so 0 can mean not placed yet.
        extraAt[a] = start + upper + 1
        extraUpper[a] = start + upper + extraUpper[a] + lower
        nearStart[a] = start
        nearUsed = start + nearCount[a] + extraTotal[a]
      }
      for (let i = 0; i < extras; i++) {
        const a = extraFirst[i], b = extraSecond[i]
        if (b >= a) { out[extraAt[a] - 1] = b; extraAt[a]++; nearUpper[a]++ } else out[extraUpper[a]++] = b
      }
      for (let i = 0; i < extras; i++) {
        const a = extraFirst[i]
        if (!extraTotal[a]) continue
        nearCount[a] += extraTotal[a]
        extraTotal[a] = 0; extraUpper[a] = 0; extraAt[a] = 0
      }
    }
    nearFresh = true
    nearAt!.set(positions)
  }
  function near(k: number) {
    if (!nearFresh) {
      // Patched when only a few leaves moved and the reach is the same; otherwise made again.
      const reach = (clearance + clearance * 1e-3) * (1 + 1e-6)
      if (nearPatchable && reach === nearReach && pendingCount * 16 <= nodeCount) patchNear()
      else buildNear()
    }
    return nearStart[k]
  }
  // The leaf holding each face, and for each vertex the leaf of the first face around it (-1 for a vertex on no face).
  const faceLeaf = new Int32Array(faceCount)
  for (let k = 0; k < nodeCount; k++) if (nodeRight[k] < 0) for (let f = nodeStart[k]; f < nodeEnd[k]; f++) faceLeaf[f] = k
  const vertexLeaf = new Int32Array(vertexCount).fill(-1)
  for (let i = 0; i < collisionIndices.length; i++) if (vertexLeaf[collisionIndices[i]] < 0) vertexLeaf[collisionIndices[i]] = faceLeaf[(i - i % 3) / 3]

  // For each face, the later faces (in the tree's order) that share a corner with it, in order and ended by faceCount,
  // so the crossing check passes over neighbors without comparing corners.
  const { laterStart, later } = laterFaces(collisionIndices, vertexFaceStart, vertexFaces, faceCount)
  const neighborMark = new Int32Array(faceCount)

  // Vertices where the starting surface already crossed itself. Faces touching them are not
  // checked against each other, so only new crossings block a step.
  let exempt: Uint8Array | null = null
  const faceExempt = new Uint8Array(faceCount)
  const sharesVertex = (i: number, j: number) => {
    for (let u = 0; u < 3; u++) {
      for (let v = 0; v < 3; v++) {
        if (collisionIndices[i + u] === collisionIndices[j + v]) return true
      }
    }
    return false
  }
  const first = new ExtendedTriangle(), second = new ExtendedTriangle()
  const loadFace = (target: ExtendedTriangle, offset: number) => {
    target.a.fromArray(positions, collisionIndices[offset] * 3)
    target.b.fromArray(positions, collisionIndices[offset + 1] * 3)
    target.c.fromArray(positions, collisionIndices[offset + 2] * 3)
    target.needsUpdate = true
  }

  // Each face's plane as ExtendedTriangle.update makes it, with Triangle.getNormal and Plane's arithmetic written out
  // in numbers (normal, constant), and the range of the face's own corners along that normal, found once per check.
  const facePlanes = new Float64Array(faceCount * 6), facePlaneRound = new Uint32Array(faceCount)
  let checkRound = 0, sideMargin = 0
  function facePlane(f: number) {
    const q = f * 6
    if (facePlaneRound[f] === checkRound) return q
    facePlaneRound[f] = checkRound
    const ia = collisionIndices[f * 3] * 3, ib = collisionIndices[f * 3 + 1] * 3, ic = collisionIndices[f * 3 + 2] * 3
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2]
    const bx = positions[ib], by = positions[ib + 1], bz = positions[ib + 2]
    const cx = positions[ic], cy = positions[ic + 1], cz = positions[ic + 2]
    const cbx = cx - bx, cby = cy - by, cbz = cz - bz, abx = ax - bx, aby = ay - by, abz = az - bz
    let nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx
    const lengthSq = nx * nx + ny * ny + nz * nz
    if (lengthSq > 0) {
      const scale = 1 / Math.sqrt(lengthSq)
      nx *= scale; ny *= scale; nz *= scale
    } else {
      nx = 0; ny = 0; nz = 0
    }
    const pa = nx * ax + ny * ay + nz * az, pb = nx * bx + ny * by + nz * bz, pc = nx * cx + ny * cy + nz * cz
    facePlanes[q] = nx; facePlanes[q + 1] = ny; facePlanes[q + 2] = nz
    facePlanes[q + 3] = -(ax * nx + ay * ny + az * nz)
    facePlanes[q + 4] = Math.min(pa, pb, pc); facePlanes[q + 5] = Math.max(pa, pb, pc)
    return q
  }
  // Face i's corners against face j's plane (offsets in collisionIndices): 1 when they all lie on one side of it, beyond
  // j's own corners and farther than the margin; 2 when they all lie farther than the margin from it, but not as for 1;
  // 0 otherwise. Rounding here is at most a few parts in 10^16 of the model's size, and the margin is 10^-12 of it.
  const side = (i: number, j: number) => {
    const q = facePlane(j / 3)
    const nx = facePlanes[q], ny = facePlanes[q + 1], nz = facePlanes[q + 2]
    const constant = facePlanes[q + 3], low = facePlanes[q + 4], high = facePlanes[q + 5]
    // Each corner's side, as numbers joined with & and |: the same answer as testing corner by corner, without branches
    // the processor can't predict.
    let above = 1, below = 1, clear = 1
    for (let k = 0; k < 3; k++) {
      const p = collisionIndices[i + k] * 3
      const projection = nx * positions[p] + ny * positions[p + 1] + nz * positions[p + 2]
      const distance = projection + constant
      const over = +(distance > sideMargin), under = +(distance < -sideMargin)
      above &= over & +(projection > high)
      below &= under & +(projection < low)
      clear &= over | under
    }
    return (above | below) === 1 ? 1 : clear * 2
  }
  // Whether there is a gap between two faces that the exact test says cross. It can be wrong for faces nearly in one
  // plane whose edges lie along one line: on the flat sides of a cup, it called faces 0.13 apart crossing. Faces that
  // move get past that a step later, but where they are held in place, by gravity or Hold parts that don't grow, every
  // later step was taken back too, and growth stopped for good.
  //
  // Two faces are apart exactly when some direction separates them: one of their normals, or a direction across an edge
  // of each. (Faces exactly in one plane also need the directions within it, but there the exact test tries those
  // itself.) Any direction with a gap is proof, however roughly it was found, so this never overrules a true crossing.
  // Faces closer than a millionth of the model's size, near the rounding of its float32 points, count as touching, as
  // before.
  const gapBetween = (i: number, j: number) => {
    const A = [0, 1, 2].map(k => at3(positions, collisionIndices[i + k])), B = [0, 1, 2].map(k => at3(positions, collisionIndices[j + k]))
    const edges = (T: Point[]) => T.map((p, k) => minus(T[(k + 1) % 3], p)), edgesA = edges(A), edgesB = edges(B)
    const normalA = cross(edgesA[0], edgesA[1]), normalB = cross(edgesB[0], edgesB[1])
    const size = Math.max(...A.flat().map(Math.abs), ...B.flat().map(Math.abs))
    const separates = (axis: Point) => {
      const a = A.map(p => dot(axis, p)), b = B.map(p => dot(axis, p)), gap = 1e-6 * size * Math.hypot(...axis)
      return Math.min(...a) > Math.max(...b) + gap || Math.min(...b) > Math.max(...a) + gap
    }
    return separates(normalA) || separates(normalB) || edgesA.some(e => edgesB.some(f => separates(cross(e, f))))
  }
  // Faces i < j that are near and share no corner: the exact test, lower face first as before, unless it surely answers
  // no, so the triangles needn't be built. Its yes is checked for a gap.
  //
  // When every corner of face i lies on one side of j's plane (side 1): if the two normals are nearly parallel, the
  // exact test separates the faces along j's normal with these very numbers; otherwise no side of face i reaches j's
  // plane, so it finds no crossing segment.
  //
  // When every corner of face j lies on one side of i's plane: with nearly parallel normals, the exact test separates the
  // faces along i's normal, the first axis it tries. Otherwise it first finds where face i's sides meet j's plane, and a
  // single such point inside face j means a crossing, by Triangle.containsPoint, which can call a point just outside a
  // sliver face inside. So this holds only when no corner of face i is near j's plane (side 2): then two sides of face i
  // meet the plane or none do, and no side of face j reaches i's plane, so the test answers no.
  const crosses = (i: number, j: number) => {
    const s = side(i, j)
    if (s === 1 || (s === 2 && side(j, i) === 1)) return false
    loadFace(second, j)
    loadFace(first, i)
    return first.intersectsTriangle(second) && !gapBetween(i, j)
  }

  // 0.19.2's check, word for word: three-mesh-bvh's bvhcast crosses the tree with itself and tests, after the same
  // filters, every pair of faces in two leaves whose boxes overlap. Used for the shapes it treated in its own way: a
  // point with no number (NaN), which leaves a face's box unbounded along that axis for the filter, and a point at
  // infinity, which makes bvhcast's moved boxes NaN, so that in a tree of more than one leaf it tests no faces at all.
  // Only a model that has blown up has either, so its speed doesn't matter.
  const exemptFace = (offset: number) => Boolean(exempt && (exempt[collisionIndices[offset]]
    || exempt[collisionIndices[offset + 1]] || exempt[collisionIndices[offset + 2]]))
  const boundsApart = (i: number, j: number, margin: number) => {
    for (let axis = 0; axis < 3; axis++) {
      const a0 = positions[collisionIndices[i] * 3 + axis], a1 = positions[collisionIndices[i + 1] * 3 + axis]
      const a2 = positions[collisionIndices[i + 2] * 3 + axis]
      const b0 = positions[collisionIndices[j] * 3 + axis], b1 = positions[collisionIndices[j + 1] * 3 + axis]
      const b2 = positions[collisionIndices[j + 2] * 3 + axis]
      if (Math.min(a0, a1, a2) > Math.max(b0, b1, b2) + margin || Math.min(b0, b1, b2) > Math.max(a0, a1, a2) + margin) return true
    }
    return false
  }
  function intersectsAsBefore() {
    tree.refit()
    const margin = clearance * 1e-3
    return tree.bvhcast(tree, identity, {
      intersectsRanges(offset1, count1, offset2, count2) {
        for (let face2 = offset2; face2 < offset2 + count2; face2++) {
          const j = face2 * 3
          let loaded = false
          for (let face1 = offset1; face1 < offset1 + count1; face1++) {
            if (face1 >= face2) continue
            const i = face1 * 3
            if (sharesVertex(i, j) || (exempt && exemptFace(i) && exemptFace(j)) || boundsApart(i, j, margin)) continue
            if (!loaded) { loadFace(second, j); loaded = true }
            loadFace(first, i)
            if (first.intersectsTriangle(second)) return true
          }
        }
        return false
      },
    })
  }

  // A crossing can only appear between faces where at least one has moved since a shape that had none: two faces that
  // didn't move are the two faces that didn't cross. So once a check finds no crossing, its positions and leaf boxes are
  // kept, and the next check tests only pairs with a moved face, and pairs in two leaves that it didn't meet then. Moved
  // is compared bit for bit. Ignoring crossings (setExempt) or a new margin forgets the clean shape, and a new mesh makes
  // a new checker.
  let cleanBits: Uint32Array | null = null, cleanMargin = 0
  const cleanBounds = new Float32Array(nodeCount * 6), leafMeet = new Uint8Array(nodeCount)
  const vertexMoved = new Uint8Array(vertexCount), faceMoved = new Uint8Array(faceCount), nodeMoved = new Uint8Array(nodeCount)
  // Marks the faces and leaves with a point that moved since the clean shape, and tells whether any point is NaN. The
  // clean shape has none, since a check with one is 0.19.2's, so only a moved point can be.
  function markMoved() {
    if (exempt) {
      for (let f = 0, o = 0; f < faceCount; f++, o += 3) {
        faceExempt[f] = exempt[collisionIndices[o]] || exempt[collisionIndices[o + 1]] || exempt[collisionIndices[o + 2]] ? 1 : 0
      }
    }
    // A float32 is NaN when its exponent bits are all ones and its fraction isn't zero.
    let nan = 0
    if (!cleanBits) {
      faceMoved.fill(1)
      nodeMoved.fill(1)
      for (let i = 0; i < positionBits.length; i++) nan |= +((positionBits[i] & 0x7fffffff) > 0x7f800000)
      return nan === 1
    }
    for (let v = 0, p = 0; v < vertexCount; v++, p += 3) {
      const x = positionBits[p], y = positionBits[p + 1], z = positionBits[p + 2]
      const moved = x !== cleanBits[p] || y !== cleanBits[p + 1] || z !== cleanBits[p + 2] ? 1 : 0
      vertexMoved[v] = moved
      nan |= moved & (+((x & 0x7fffffff) > 0x7f800000) | +((y & 0x7fffffff) > 0x7f800000) | +((z & 0x7fffffff) > 0x7f800000))
    }
    for (let f = 0, o = 0; f < faceCount; f++, o += 3) {
      faceMoved[f] = vertexMoved[collisionIndices[o]] | vertexMoved[collisionIndices[o + 1]] | vertexMoved[collisionIndices[o + 2]]
    }
    for (let k = nodeCount - 1; k >= 0; k--) {
      const right = nodeRight[k]
      if (right >= 0) { nodeMoved[k] = nodeMoved[k + 1] | nodeMoved[right]; continue }
      let moved = 0
      for (let f = nodeStart[k]; f < nodeEnd[k]; f++) moved |= faceMoved[f]
      nodeMoved[k] = moved
    }
    return nan === 1
  }

  // True if any two nonadjacent faces cross. Faces are read straight from the index, and a face is built
  // for the exact test only after the cheap checks, instead of for every pair in overlapping leaves.
  function intersects() {
    refit()
    const margin = clearance * 1e-3
    if (margin !== cleanMargin) { cleanBits = null; cleanMargin = margin }
    const nan = markMoved()
    let size = 1
    for (let axis = 0; axis < 6; axis++) size = Math.max(size, Math.abs(bounds[axis]))
    if (nan || !(size < Infinity)) return intersectsAsBefore()
    // Nothing moved since a clean shape (only then is nothing marked): still clean.
    if (!nodeMoved[0]) { cleanBits!.set(positionBits); return false }
    if (++checkRound === 0xffffffff) { facePlaneRound.fill(0); checkRound = 1 }
    // The plane test's margin: many orders of magnitude above its rounding, at any model size.
    sideMargin = 1e-12 * size
    // The near lists hold every leaf within their reach of each leaf. They still hold every leaf within the margin as
    // long as no point has moved more than half their spare reach since they were made; otherwise they're made again.
    let shift = Infinity
    if (nearAt) {
      shift = 0
      for (let i = 0; i < positions.length; i++) {
        const d = Math.abs(positions[i] - nearAt[i])
        if (d > shift) shift = d
        else if (d !== d) shift = Infinity
      }
    }
    if (!(2 * shift + margin <= nearReach * (1 - 1e-6))) buildNear()
    // Each face meets the faces after it: in its own leaf, and in the near leaves after it whose boxes overlap its
    // leaf's box, the leaves bvhcast met. Each pair of faces is met once, and only pairs with a face that moved since the
    // last clean shape, or in two leaves that didn't overlap then. The answer is the same in any order.
    const list = nearList, boxes = bounds, faceBoxes = faceBounds, after = later, movedFaces = faceMoved, marks = neighborMark
    const then = cleanBits ? cleanBounds : null, meet = leafMeet
    for (let k = 0; k < nodeCount; k++) {
      if (nodeRight[k] >= 0) continue
      // Only the near leaves from k on: the list keeps them first.
      const first = nearStart[k], to = first + nearUpper[k], kb = k * 6
      // 1 for each near leaf whose box overlaps k's, touching included, as Box3.intersectsBox tests: bvhcast met these.
      // 2 if they overlapped at the clean shape too: every pair of their faces that hasn't moved since was tested then
      // and found apart, or passed over by a filter that depends only on the two faces.
      const x0 = boxes[kb], y0 = boxes[kb + 1], z0 = boxes[kb + 2], x1 = boxes[kb + 3], y1 = boxes[kb + 4], z1 = boxes[kb + 5]
      for (let n = first; n < to; n++) {
        const lb = list[n] * 6
        let state = +(boxes[lb + 3] >= x0) & +(boxes[lb] <= x1) & +(boxes[lb + 4] >= y0) & +(boxes[lb + 1] <= y1)
          & +(boxes[lb + 5] >= z0) & +(boxes[lb + 2] <= z1)
        if (state === 1 && then !== null) {
          state += +(then[lb + 3] >= then[kb]) & +(then[lb] <= then[kb + 3]) & +(then[lb + 4] >= then[kb + 1])
            & +(then[lb + 1] <= then[kb + 4]) & +(then[lb + 5] >= then[kb + 2]) & +(then[lb + 2] <= then[kb + 5])
        }
        meet[n - first] = state
      }
      for (let f = nodeStart[k], end = nodeEnd[k]; f < end; f++) {
        const moved = movedFaces[f], fb = f * 6
        const lowX = faceBoxes[fb], lowY = faceBoxes[fb + 1], lowZ = faceBoxes[fb + 2]
        const highX = faceBoxes[fb + 3], highY = faceBoxes[fb + 4], highZ = faceBoxes[fb + 5]
        const reachX = highX + margin, reachY = highY + margin, reachZ = highZ + margin
        // Mark the later faces that share a corner with f. Only f marks with f + 1, and the mesh never changes, so a
        // mark of f + 1 means a neighbor of f even if it was left by an earlier check.
        for (let at = laterStart[f], g = after[at]; g < faceCount; g = after[++at]) marks[g] = f + 1
        const mark = f + 1
        const fExempt = exempt !== null && faceExempt[f] === 1
        for (let n = first; n < to; n++) {
          const state = meet[n - first]
          if (state === 0) continue
          const leaf = list[n], known = state === 2
          if (known && !moved && !nodeMoved[leaf]) continue
          // A face whose box is apart from the leaf's by more than the margin is apart from all its faces' boxes.
          const lb = leaf * 6
          if (+(lowX > boxes[lb + 3] + margin) | +(boxes[lb] > reachX) | +(lowY > boxes[lb + 4] + margin)
            | +(boxes[lb + 1] > reachY) | +(lowZ > boxes[lb + 5] + margin) | +(boxes[lb + 2] > reachZ)) continue
          for (let g = leaf === k ? f + 1 : nodeStart[leaf], last = nodeEnd[leaf]; g < last; g++) {
            if (known && !moved && !movedFaces[g]) continue
            // The old check's filters, cheapest first, which can't change its answer: a shared corner (most pairs met
            // are neighbors), boxes apart by more than the margin, both faces exempt. Then the exact test, lower face
            // first.
            if (marks[g] === mark) continue
            const o = g * 6
            if (+(lowX > faceBoxes[o + 3] + margin) | +(faceBoxes[o] > reachX) | +(lowY > faceBoxes[o + 4] + margin)
              | +(faceBoxes[o + 1] > reachY) | +(lowZ > faceBoxes[o + 5] + margin) | +(faceBoxes[o + 2] > reachZ)) continue
            if (fExempt && faceExempt[g]) continue
            if (crosses(f * 3, g * 3)) return true
          }
        }
      }
    }
    if (!cleanBits) cleanBits = new Uint32Array(positionBits.length)
    cleanBits.set(positionBits)
    cleanBounds.set(bounds)
    return false
  }

  // Every crossing pair, and the vertices of the faces involved.
  function crossings() {
    tree.refit()
    const vertices = new Set<number>()
    let pairs = 0
    tree.bvhcast(tree, identity, {
      intersectsTriangles(a, b, first, second) {
        const i = first * 3, j = second * 3
        if (first >= second || sharesVertex(i, j) || !a.intersectsTriangle(b) || gapBetween(i, j)) return false
        pairs++
        for (let k = 0; k < 3; k++) { vertices.add(collisionIndices[i + k]); vertices.add(collisionIndices[j + k]) }
        return false
      },
    })
    return { pairs, vertices: [...vertices] }
  }

  let clearance = CONTACT_DEFAULTS.distance
  let settings: ContactSettings | undefined
  const offsets = new Int32Array(vertexCount).fill(-1)

  // Unique mesh edges, so crossing edges can be separated even when every corner is far away. They are numbered in the
  // order a walk over the triangles first meets them, with their ends as first met. Each vertex keeps a short list of
  // its edges to vertices not below it, so finding a side's edge takes a few comparisons instead of a hash lookup.
  const edgeHead = new Int32Array(vertexCount).fill(-1), edgeNext = new Int32Array(indices.length)
  const edgeHigh = new Int32Array(indices.length), edgeEndsAll = new Int32Array(indices.length * 2)
  let edgeTotal = 0
  const findEdge = (u: number, v: number) => {
    const low = u < v ? u : v, high = u < v ? v : u
    for (let e = edgeHead[low]; e >= 0; e = edgeNext[e]) if (edgeHigh[e] === high) return e
    return -1
  }
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const u = indices[i + j], v = indices[i + (j + 1) % 3]
      if (findEdge(u, v) >= 0) continue
      const low = u < v ? u : v
      edgeHigh[edgeTotal] = u < v ? v : u
      edgeNext[edgeTotal] = edgeHead[low]
      edgeHead[low] = edgeTotal
      edgeEndsAll[edgeTotal * 2] = u
      edgeEndsAll[edgeTotal * 2 + 1] = v
      edgeTotal++
    }
  }
  const edgeEnds = edgeEndsAll.slice(0, edgeTotal * 2)
  // The edge number of each triangle side, in the BVH's triangle order, so the edge search needs no lookups.
  const faceEdges = new Int32Array(collisionIndices.length)
  for (let i = 0; i < collisionIndices.length; i += 3) {
    for (let j = 0; j < 3; j++) faceEdges[i + j] = findEdge(collisionIndices[i + j], collisionIndices[i + (j + 1) % 3])
  }
  // Where the old search met each edge: leaves in node order, each leaf's edges once, in the order its faces' sides meet
  // them. An edge on faces in two leaves is met in both; the first meeting is in the leaf of its first face, and later
  // ones can't come out closer, so a meeting's number (its key) gives the order the old search measured edges in.
  const edgeCount = edgeEnds.length / 2
  const edgeLeaf = new Int32Array(edgeCount).fill(-1)
  for (let o = 0; o < faceEdges.length; o++) if (edgeLeaf[faceEdges[o]] < 0) edgeLeaf[faceEdges[o]] = faceLeaf[(o - o % 3) / 3]
  const meetingStart = new Int32Array(edgeCount + 1)
  const edgeSeen = new Int32Array(edgeCount).fill(-1)
  for (let k = 0; k < nodeCount; k++) {
    if (nodeRight[k] >= 0) continue
    for (let o = nodeStart[k] * 3; o < nodeEnd[k] * 3; o++) {
      if (edgeSeen[faceEdges[o]] !== k) { edgeSeen[faceEdges[o]] = k; meetingStart[faceEdges[o] + 1]++ }
    }
  }
  for (let e = 0; e < edgeCount; e++) meetingStart[e + 1] += meetingStart[e]
  const meetingLeaf = new Int32Array(meetingStart[edgeCount]), meetingKey = new Int32Array(meetingStart[edgeCount])
  {
    const fill = meetingStart.slice(0, edgeCount)
    edgeSeen.fill(-1)
    let key = 0
    for (let k = 0; k < nodeCount; k++) {
      if (nodeRight[k] >= 0) continue
      for (let o = nodeStart[k] * 3; o < nodeEnd[k] * 3; o++) {
        const e = faceEdges[o]
        if (edgeSeen[e] === k) continue
        edgeSeen[e] = k
        meetingLeaf[fill[e]] = k
        meetingKey[fill[e]++] = key++
      }
    }
  }
  // The search keeps each edge once, in the leaf of its first face, with its ends and first key, and per search its box
  // and whether it can move. Each leaf's edges come highest number first, so a search for the edges above one can stop
  // at the first edge below it; leafTop is a leaf's highest edge (-1 if none).
  const slotStart = new Int32Array(nodeCount + 1)
  for (let e = 0; e < edgeCount; e++) slotStart[edgeLeaf[e] + 1]++
  for (let k = 0; k < nodeCount; k++) slotStart[k + 1] += slotStart[k]
  const slotEdge = new Int32Array(edgeCount), slotEnds = new Int32Array(edgeCount * 2), slotKey = new Int32Array(edgeCount)
  {
    const fill = slotStart.slice(0, nodeCount)
    for (let e = edgeCount - 1; e >= 0; e--) {
      const m = fill[edgeLeaf[e]]++
      slotEdge[m] = e
      slotEnds[m * 2] = edgeEnds[e * 2]
      slotEnds[m * 2 + 1] = edgeEnds[e * 2 + 1]
      slotKey[m] = meetingKey[meetingStart[e]]
    }
  }
  const leafTop = new Int32Array(nodeCount).fill(-1)
  for (let k = 0; k < nodeCount; k++) if (slotStart[k + 1] > slotStart[k]) leafTop[k] = slotEdge[slotStart[k]]
  const slotBounds = new Float32Array(edgeCount * 6), slotLive = new Uint8Array(edgeCount), edgeLive = new Uint8Array(edgeCount)
  const leafLive = new Uint8Array(nodeCount)
  // The key of edge e's first meeting in a leaf whose box meets the query box, as the old search met it, or -1 if the
  // old search met it nowhere.
  function meetingIn(e: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    for (let i = meetingStart[e]; i < meetingStart[e + 1]; i++) {
      const lb = meetingLeaf[i] * 6
      if (x1 >= bounds[lb] && x0 <= bounds[lb + 3] && y1 >= bounds[lb + 1] && y0 <= bounds[lb + 4] && z1 >= bounds[lb + 2]
        && z0 <= bounds[lb + 5]) return meetingKey[i]
    }
    return -1
  }

  // Closest points between the segment from p1 along d1 and the segment from p2 along d2 (Ericson, Real-Time Collision
  // Detection 5.1.9), as the Vector3 version computed them. Writes the parameters to segmentS and segmentT, so the hot
  // loop allocates nothing.
  let segmentS = 0, segmentT = 0
  function segmentParameters(p1x: number, p1y: number, p1z: number, d1x: number, d1y: number, d1z: number,
    p2x: number, p2y: number, p2z: number, d2x: number, d2y: number, d2z: number) {
    const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z
    const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz
    if (a < 1e-16 && e < 1e-16) { segmentS = 0; segmentT = 0; return }
    if (a < 1e-16) { segmentS = 0; segmentT = Math.min(1, Math.max(0, f / e)); return }
    const c = d1x * rx + d1y * ry + d1z * rz
    if (e < 1e-16) { segmentS = Math.min(1, Math.max(0, -c / a)); segmentT = 0; return }
    const b = d1x * d2x + d1y * d2y + d1z * d2z, denominator = a * e - b * b
    let s = denominator > 1e-16 ? Math.min(1, Math.max(0, (b * f - c * e) / denominator)) : 0
    let t = (b * s + f) / e
    if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)) }
    else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)) }
    segmentS = s
    segmentT = t
  }
  // The squared distance from a point to the face at offset o: three.js's Triangle.closestPointToPoint (Ericson 5.1.5)
  // and Vector3.distanceToSquared written out in numbers, operation for operation.
  function faceDistanceSquared(o: number, px: number, py: number, pz: number) {
    const ia = collisionIndices[o] * 3, ib = collisionIndices[o + 1] * 3, ic = collisionIndices[o + 2] * 3
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2]
    const bx = positions[ib], by = positions[ib + 1], bz = positions[ib + 2]
    const cx = positions[ic], cy = positions[ic + 1], cz = positions[ic + 2]
    const abx = bx - ax, aby = by - ay, abz = bz - az
    const acx = cx - ax, acy = cy - ay, acz = cz - az
    const apx = px - ax, apy = py - ay, apz = pz - az
    const da = abx * apx + aby * apy + abz * apz, db = acx * apx + acy * apy + acz * apz
    let nx: number, ny: number, nz: number
    if (da <= 0 && db <= 0) { nx = ax; ny = ay; nz = az }
    else {
      const bpx = px - bx, bpy = py - by, bpz = pz - bz
      const dc = abx * bpx + aby * bpy + abz * bpz, dd = acx * bpx + acy * bpy + acz * bpz
      if (dc >= 0 && dd <= dc) { nx = bx; ny = by; nz = bz }
      else {
        const vc = da * dd - dc * db
        if (vc <= 0 && da >= 0 && dc <= 0) {
          const v = da / (da - dc)
          nx = ax + abx * v; ny = ay + aby * v; nz = az + abz * v
        } else {
          const cpx = px - cx, cpy = py - cy, cpz = pz - cz
          const de = abx * cpx + aby * cpy + abz * cpz, df = acx * cpx + acy * cpy + acz * cpz
          if (df >= 0 && de <= df) { nx = cx; ny = cy; nz = cz }
          else {
            const vb = de * db - da * df
            if (vb <= 0 && db >= 0 && df <= 0) {
              const w = db / (db - df)
              nx = ax + acx * w; ny = ay + acy * w; nz = az + acz * w
            } else {
              const va = dc * df - de * dd
              if (va <= 0 && (dd - dc) >= 0 && (de - df) >= 0) {
                const w = (dd - dc) / ((dd - dc) + (de - df))
                nx = bx + (cx - bx) * w; ny = by + (cy - by) * w; nz = bz + (cz - bz) * w
              } else {
                const denominator = 1 / (va + vb + vc)
                const v = vb * denominator, w = vc * denominator
                nx = ax + abx * v + acx * w; ny = ay + aby * v + acy * w; nz = az + abz * v + acz * w
              }
            }
          }
        }
      }
    }
    const dx = px - nx, dy = py - ny, dz = pz - nz
    return dx * dx + dy * dy + dz * dz
  }

  // The point of the face with corners at ia, ib, ic in source nearest to (px, py, pz), into nearX, nearY, nearZ:
  // Triangle.closestPointToPoint written out in numbers, operation for operation, as in faceDistanceSquared.
  let nearX = 0, nearY = 0, nearZ = 0
  function closestOnFace(source: Float32Array, ia: number, ib: number, ic: number, px: number, py: number, pz: number) {
    const ax = source[ia], ay = source[ia + 1], az = source[ia + 2]
    const bx = source[ib], by = source[ib + 1], bz = source[ib + 2]
    const cx = source[ic], cy = source[ic + 1], cz = source[ic + 2]
    const abx = bx - ax, aby = by - ay, abz = bz - az
    const acx = cx - ax, acy = cy - ay, acz = cz - az
    const apx = px - ax, apy = py - ay, apz = pz - az
    const da = abx * apx + aby * apy + abz * apz, db = acx * apx + acy * apy + acz * apz
    if (da <= 0 && db <= 0) { nearX = ax; nearY = ay; nearZ = az; return }
    const bpx = px - bx, bpy = py - by, bpz = pz - bz
    const dc = abx * bpx + aby * bpy + abz * bpz, dd = acx * bpx + acy * bpy + acz * bpz
    if (dc >= 0 && dd <= dc) { nearX = bx; nearY = by; nearZ = bz; return }
    const vc = da * dd - dc * db
    if (vc <= 0 && da >= 0 && dc <= 0) {
      const v = da / (da - dc)
      nearX = ax + abx * v; nearY = ay + aby * v; nearZ = az + abz * v
      return
    }
    const cpx = px - cx, cpy = py - cy, cpz = pz - cz
    const de = abx * cpx + aby * cpy + abz * cpz, df = acx * cpx + acy * cpy + acz * cpz
    if (df >= 0 && de <= df) { nearX = cx; nearY = cy; nearZ = cz; return }
    const vb = de * db - da * df
    if (vb <= 0 && db >= 0 && df <= 0) {
      const w = db / (db - df)
      nearX = ax + acx * w; nearY = ay + acy * w; nearZ = az + acz * w
      return
    }
    const va = dc * df - de * dd
    if (va <= 0 && (dd - dc) >= 0 && (de - df) >= 0) {
      const w = (dd - dc) / ((dd - dc) + (de - df))
      nearX = bx + (cx - bx) * w; nearY = by + (cy - by) * w; nearZ = bz + (cz - bz) * w
      return
    }
    const denominator = 1 / (va + vb + vc)
    const v = vb * denominator, w = vc * denominator
    nearX = ax + abx * v + acx * w; nearY = ay + aby * v + acy * w; nearZ = az + abz * v + acz * w
  }

  // Push apart nonlocal edges that come within clearance, keeping each pair on its last accepted side.
  function repelEdges(previous: Float32Array, touched?: Uint8Array, active?: Uint8Array) {
    const pairs: number[] = []
    // An edge entirely outside the query box, with a small margin for rounding, is farther than clearance.
    const margin = clearance * 1e-3
    for (let e = 0; e < edgeCount; e++) edgeLive[e] = !active || active[edgeEnds[e * 2]] || active[edgeEnds[e * 2 + 1]] ? 1 : 0
    for (let k = 0; k < nodeCount; k++) {
      let all = 1
      for (let m = slotStart[k], end = slotStart[k + 1]; m < end; m++) {
        const a = slotEnds[m * 2] * 3, b = slotEnds[m * 2 + 1] * 3, o = m * 6
        const ax = positions[a], ay = positions[a + 1], az = positions[a + 2]
        const bx = positions[b], by = positions[b + 1], bz = positions[b + 2]
        slotBounds[o] = Math.min(ax, bx); slotBounds[o + 1] = Math.min(ay, by); slotBounds[o + 2] = Math.min(az, bz)
        slotBounds[o + 3] = Math.max(ax, bx); slotBounds[o + 4] = Math.max(ay, by); slotBounds[o + 5] = Math.max(az, bz)
        all &= slotLive[m] = edgeLive[slotEdge[m]]
      }
      leafLive[k] = all
    }
    // Local copies of what the loop reads, so V8 keeps them in registers instead of reloading them from the closure.
    near(0)
    const list = nearList, starts = nearStart, counts = nearCount, c = clearance, oneLeaf = rootLeaf
    const at = positions, ends = edgeEnds, live = edgeLive, groups = edgeLeaf, boxes = bounds, firsts = slotStart
    const edges = slotEdge, edgesLive = slotLive, edgeBoxes = slotBounds, edgePoints = slotEnds, keys = slotKey, tops = leafTop
    const leavesLive = leafLive
    // The cheap bound below rules an edge out only when it is farther than the best by this much: many orders of
    // magnitude above the rounding of the bound and of the edge distance, at any model size (the root box holds every point).
    let size = 1
    for (let axis = 0; axis < 6; axis++) size = Math.max(size, Math.abs(boxes[axis]))
    const slack = 1e-9 * size
    for (let e1 = 0; e1 < edgeCount; e1++) {
      if (!live[e1]) continue
      const u = ends[e1 * 2], v = ends[e1 * 2 + 1]
      const ux = at[u * 3], uy = at[u * 3 + 1], uz = at[u * 3 + 2]
      const vx = at[v * 3], vy = at[v * 3 + 1], vz = at[v * 3 + 2]
      // Twice the edge's midpoint, and its direction, for the bound. The direction's squared length is the edge
      // distance's first sum, the same for every edge e1 is measured against.
      const mx = ux + vx, my = uy + vy, mz = uz + vz, dx = vx - ux, dy = vy - uy, dz = vz - uz
      const aa = dx * dx + dy * dy + dz * dz
      // The edge's box grown by clearance, as Box3 expandByPoint and expandByScalar make it.
      const x0 = Math.min(ux, vx) + -c, y0 = Math.min(uy, vy) + -c, z0 = Math.min(uz, vz) + -c
      const x1 = Math.max(ux, vx) + c, y1 = Math.max(uy, vy) + c, z1 = Math.max(uz, vz) + c
      const minX = x0 - margin, minY = y0 - margin, minZ = z0 - margin
      const maxX = x1 + margin, maxY = y1 + margin, maxZ = z1 + margin
      // The old search measured edges one after another and kept the first of equally close ones. Here they come in
      // another order, so a tie goes to the edge the old search met first, by key: the same edge wins.
      let best = c, partner = -1, bestKey = 0
      const group = groups[e1], from = starts[group], to = from + counts[group]
      for (let n = from; n < to; n++) {
        const leaf = list[n], allLive = leavesLive[leaf]
        // Each pair is found from its lower edge, unless that edge is skipped as inactive.
        if (allLive && tops[leaf] <= e1) continue
        // The box tests join their comparisons, as numbers, with & and | instead of && and ||: the same answer, NaN
        // included, with one branch instead of six that the processor can't predict.
        const lb = leaf * 6
        if (!oneLeaf && !(+(maxX >= boxes[lb]) & +(minX <= boxes[lb + 3]) & +(maxY >= boxes[lb + 1]) & +(minY <= boxes[lb + 4])
          & +(maxZ >= boxes[lb + 2]) & +(minZ <= boxes[lb + 5]))) continue
        for (let m = firsts[leaf], last = firsts[leaf + 1]; m < last; m++) {
          const e2 = edges[m]
          if (e2 <= e1) {
            if (allLive) break
            if (edgesLive[m]) continue
          }
          // Only edges that share an endpoint are skipped, so a sharp crease cannot fold through itself. Most edges near
          // this one are such neighbors, so they are passed over before their boxes are read.
          const a2 = edgePoints[m * 2], b2 = edgePoints[m * 2 + 1]
          if (a2 === u || a2 === v || b2 === u || b2 === v) continue
          const b = m * 6
          const lowX = edgeBoxes[b], lowY = edgeBoxes[b + 1], lowZ = edgeBoxes[b + 2]
          const highX = edgeBoxes[b + 3], highY = edgeBoxes[b + 4], highZ = edgeBoxes[b + 5]
          if (+(highX < minX) | +(lowX > maxX) | +(highY < minY) | +(lowY > maxY) | +(highZ < minZ) | +(lowZ > maxZ)) continue
          // A lower bound first: seen along the line between the two midpoints, the edges are at least
          // |w| - (|d1.w| + |d2.w|) / (2|w|) apart, where w joins the midpoints (here with w doubled, and squared to
          // avoid a root). Every point the distance below compares lies on its edge, so when the bound is beyond the best
          // by more than the slack, the distance comes out beyond it too and the old search would not have kept this edge.
          const ax = at[a2 * 3], ay = at[a2 * 3 + 1], az = at[a2 * 3 + 2]
          const bx = at[b2 * 3], by = at[b2 * 3 + 1], bz = at[b2 * 3 + 2]
          const ex = bx - ax, ey = by - ay, ez = bz - az
          const wx = (ax + bx) - mx, wy = (ay + by) - my, wz = (az + bz) - mz
          const w2 = wx * wx + wy * wy + wz * wz
          const along = w2 - Math.abs(dx * wx + dy * wy + dz * wz) - Math.abs(ex * wx + ey * wy + ez * wz)
          const limit = best + slack
          if (along > 0 && along * along > 4 * limit * limit * w2) continue
          // An edge whose box meets the query box lies in leaves that all meet it, so the old search met it first in
          // this leaf. One only within the margin may have been met in another leaf, or nowhere.
          let key = keys[m]
          if (!oneLeaf && !(highX >= x0 && lowX <= x1 && highY >= y0 && lowY <= y1 && highZ >= z0 && lowZ <= z1)) {
            key = meetingIn(e2, x0, y0, z0, x1, y1, z1)
            if (key < 0) continue
          }
          // The distance between the edges: closestSegmentParameters and Vector3's arithmetic written out in numbers,
          // operation for operation, so it rounds exactly as they do. It works on the corners already read above (p1 is
          // u and d1 is dx, dy, dz; p2 is a2 and d2 is ex, ey, ez), as a helper V8 would not inline read them again.
          const rx = ux - ax, ry = uy - ay, rz = uz - az
          const ee = ex * ex + ey * ey + ez * ez, ff = ex * rx + ey * ry + ez * rz
          let s: number, t: number
          if (aa < 1e-16 && ee < 1e-16) { s = 0; t = 0 }
          else if (aa < 1e-16) { s = 0; t = Math.min(1, Math.max(0, ff / ee)) }
          else {
            const cc = dx * rx + dy * ry + dz * rz
            if (ee < 1e-16) { s = Math.min(1, Math.max(0, -cc / aa)); t = 0 }
            else {
              const bb = dx * ex + dy * ey + dz * ez, denominator = aa * ee - bb * bb
              s = denominator > 1e-16 ? Math.min(1, Math.max(0, (bb * ff - cc * ee) / denominator)) : 0
              t = (bb * s + ff) / ee
              if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -cc / aa)) }
              else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (bb - cc) / aa)) }
            }
          }
          const qx = (ux + dx * s) - (ax + ex * t), qy = (uy + dy * s) - (ay + ey * t), qz = (uz + dz * s) - (az + ez * t)
          const distance = Math.sqrt(qx * qx + qy * qy + qz * qz)
          if (distance < best || (distance === best && partner >= 0 && key < bestKey)) { best = distance; partner = e2; bestKey = key }
        }
      }
      if (partner >= 0) pairs.push(e1, partner)
    }

    // The corrections, one pair after another as before. closestSegmentParameters and Vector3's arithmetic are written
    // out in numbers, operation for operation, so every value rounds as before, without making arrays for each pair.
    const field = settings ? settings.field : null
    const baseDistance = CONTACT_DEFAULTS.distance, baseStrength = CONTACT_DEFAULTS.strength
    const extraDistance = (settings?.distance ?? baseDistance) - baseDistance
    const extraStrength = (settings?.strength ?? baseStrength) - baseStrength
    let corrections = 0
    for (let i = 0; i < pairs.length; i += 2) {
      const e1 = pairs[i], e2 = pairs[i + 1]
      const u1 = edgeEnds[e1 * 2], v1 = edgeEnds[e1 * 2 + 1], u2 = edgeEnds[e2 * 2], v2 = edgeEnds[e2 * 2 + 1]
      const iu1 = u1 * 3, iv1 = v1 * 3, iu2 = u2 * 3, iv2 = v2 * 3
      let p1x = positions[iu1], p1y = positions[iu1 + 1], p1z = positions[iu1 + 2]
      let p2x = positions[iu2], p2y = positions[iu2 + 1], p2z = positions[iu2 + 2]
      let d1x = positions[iv1] - p1x, d1y = positions[iv1 + 1] - p1y, d1z = positions[iv1 + 2] - p1z
      let d2x = positions[iv2] - p2x, d2y = positions[iv2 + 1] - p2y, d2z = positions[iv2 + 2] - p2z
      segmentParameters(p1x, p1y, p1z, d1x, d1y, d1z, p2x, p2y, p2z, d2x, d2y, d2z)
      const s = segmentS, t = segmentT
      let dx = (p1x + d1x * s) - (p2x + d2x * t), dy = (p1y + d1y * s) - (p2y + d2y * t), dz = (p1z + d1z * s) - (p2z + d2z * t)
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
      // The contact response: the largest field weight of the four ends blends spacing and strength toward the field's.
      let weight = 0
      if (field) {
        weight = Math.max(weight, field[u1] ?? 0)
        weight = Math.max(weight, field[v1] ?? 0)
        weight = Math.max(weight, field[u2] ?? 0)
        weight = Math.max(weight, field[v2] ?? 0)
      }
      const spacing = baseDistance + extraDistance * weight, strength = baseStrength + extraStrength * weight
      let gap = spacing
      if (rest) {
        p1x = rest[iu1]; p1y = rest[iu1 + 1]; p1z = rest[iu1 + 2]
        p2x = rest[iu2]; p2y = rest[iu2 + 1]; p2z = rest[iu2 + 2]
        d1x = rest[iv1] - p1x; d1y = rest[iv1 + 1] - p1y; d1z = rest[iv1 + 2] - p1z
        d2x = rest[iv2] - p2x; d2y = rest[iv2 + 1] - p2y; d2z = rest[iv2 + 2] - p2z
        segmentParameters(p1x, p1y, p1z, d1x, d1y, d1z, p2x, p2y, p2z, d2x, d2y, d2z)
        const restS = segmentS, restT = segmentT
        const rx = (p1x + d1x * restS) - (p2x + d2x * restT), ry = (p1y + d1y * restS) - (p2y + d2y * restT)
        const rz = (p1z + d1z * restS) - (p2z + d2z * restT)
        gap = Math.min(gap, 0.8 * Math.sqrt(rx * rx + ry * ry + rz * rz))
      }
      if (distance >= gap) continue
      // The same points at the last accepted positions (Vector3.lerp), to keep the pair on its side.
      const a1x = previous[iu1], a1y = previous[iu1 + 1], a1z = previous[iu1 + 2]
      const a2x = previous[iu2], a2y = previous[iu2 + 1], a2z = previous[iu2 + 2]
      const px = (a1x + (previous[iv1] - a1x) * s) - (a2x + (previous[iv2] - a2x) * t)
      const py = (a1y + (previous[iv1 + 1] - a1y) * s) - (a2y + (previous[iv2 + 1] - a2y) * t)
      const pz = (a1z + (previous[iv1 + 2] - a1z) * s) - (a2z + (previous[iv2 + 2] - a2z) * t)
      const crossed = dx * px + dy * py + dz * pz < 0
      if (distance < 1e-8) {
        const lengthSq = px * px + py * py + pz * pz
        if (lengthSq < 1e-16) continue
        const inverse = 1 / (Math.sqrt(lengthSq) || 1)
        dx = px * inverse; dy = py * inverse; dz = pz * inverse
      } else {
        const scale = (crossed ? -1 : 1) / distance
        dx *= scale; dy *= scale; dz *= scale
      }
      const share0 = 1 - s, share1 = s, share2 = -(1 - t), share3 = -t
      const mass = 0 + share0 * share0 + share1 * share1 + share2 * share2 + share3 * share3
      const push = strength * (gap + (crossed ? distance : -distance)) / mass
      dx *= push; dy *= push; dz *= push
      positions[iu1] += dx * share0; positions[iu1 + 1] += dy * share0; positions[iu1 + 2] += dz * share0
      positions[iv1] += dx * share1; positions[iv1 + 1] += dy * share1; positions[iv1 + 2] += dz * share1
      positions[iu2] += dx * share2; positions[iu2 + 1] += dy * share2; positions[iu2 + 2] += dz * share2
      positions[iv2] += dx * share3; positions[iv2 + 1] += dy * share3; positions[iv2 + 2] += dz * share3
      if (touched) touched[u1] = touched[v1] = touched[u2] = touched[v2] = 1
      corrections++
    }
    return corrections
  }

  // Find the closest nonlocal surface to each vertex. Collect pairs before
  // applying corrections so the boxes stay valid throughout the queries.
  // Optionally marks every vertex moved by a correction in `touched`.
  // With `active`, only vertices that can move into contact are searched: large still regions are skipped.
  function repel(previous: Float32Array, contact?: ContactSettings, touched?: Uint8Array, active?: Uint8Array) {
    settings = contact
    // Search far enough for whichever response is larger.
    clearance = Math.max(CONTACT_DEFAULTS.distance, contact?.distance ?? CONTACT_DEFAULTS.distance)
    refit()
    offsets.fill(-1)
    const reach = clearance ** 2
    // A face whose box stays farther than clearance from the point, by more than rounding, is farther than clearance.
    const margin = clearance * 1e-3
    for (let vertex = 0; vertex < vertexCount; vertex++) {
      if (active && !active[vertex]) continue
      const px = positions[vertex * 3], py = positions[vertex * 3 + 1], pz = positions[vertex * 3 + 2]
      const x0 = px + -clearance, y0 = py + -clearance, z0 = pz + -clearance
      const x1 = px + clearance, y1 = py + clearance, z1 = pz + clearance
      const minX = x0 - margin, minY = y0 - margin, minZ = z0 - margin
      const maxX = x1 + margin, maxY = y1 + margin, maxZ = z1 + margin
      let closest = reach
      const group = vertexLeaf[vertex]
      let from = 0, to: number, list: Int32Array
      if (group < 0) {
        to = leavesMeeting(x0, y0, z0, x1, y1, z1)
        list = leaves
      } else {
        from = near(group)
        to = from + nearCount[group]
        list = nearList
      }
      for (let n = from; n < to; n++) {
        // Box tests joined with & and |, as in the edge search: the same answers with fewer unpredictable branches.
        const leaf = list[n], lb = leaf * 6
        if (group >= 0 && !rootLeaf && !(+(x1 >= bounds[lb]) & +(x0 <= bounds[lb + 3]) & +(y1 >= bounds[lb + 1])
          & +(y0 <= bounds[lb + 4]) & +(z1 >= bounds[lb + 2]) & +(z0 <= bounds[lb + 5]))) continue
        for (let face = nodeStart[leaf], last = nodeEnd[leaf]; face < last; face++) {
          const offset = face * 3
          // Skip only the faces around this vertex. Faces one ring away can meet it at a sharp crease.
          if (collisionIndices[offset] === vertex || collisionIndices[offset + 1] === vertex
            || collisionIndices[offset + 2] === vertex) continue
          const b = face * 6
          if (+(faceBounds[b] > maxX) | +(faceBounds[b + 3] < minX) | +(faceBounds[b + 1] > maxY) | +(faceBounds[b + 4] < minY)
            | +(faceBounds[b + 2] > maxZ) | +(faceBounds[b + 5] < minZ)) continue
          const distance = faceDistanceSquared(offset, px, py, pz)
          // The old search met faces in tree order, lowest offset first, and kept the first of equally close ones. The
          // near lists come in another order, so a tie goes to the lower offset: the same face wins.
          if (distance < closest || (distance === closest && offset < offsets[vertex])) {
            closest = distance
            offsets[vertex] = offset
          }
        }
      }
    }

    // The corrections, vertex after vertex as before, with Triangle.closestPointToPoint, Triangle.getBarycoord and
    // Vector3's arithmetic written out in numbers, operation for operation, without making arrays for each vertex.
    const field = settings ? settings.field : null
    const baseDistance = CONTACT_DEFAULTS.distance, baseStrength = CONTACT_DEFAULTS.strength
    const extraDistance = (settings?.distance ?? baseDistance) - baseDistance
    const extraStrength = (settings?.strength ?? baseStrength) - baseStrength
    let corrections = 0
    for (let vertex = 0; vertex < offsets.length; vertex++) {
      const offset = offsets[vertex]
      if (offset < 0) continue
      const a = collisionIndices[offset] * 3, b = collisionIndices[offset + 1] * 3, c = collisionIndices[offset + 2] * 3
      const p = vertex * 3
      const px = positions[p], py = positions[p + 1], pz = positions[p + 2]
      closestOnFace(positions, a, b, c, px, py, pz)
      const nx = nearX, ny = nearY, nz = nearZ
      // The nearest point's weights on the face's corners (Triangle.getBarycoord).
      const ax = positions[a], ay = positions[a + 1], az = positions[a + 2]
      const v0x = positions[c] - ax, v0y = positions[c + 1] - ay, v0z = positions[c + 2] - az
      const v1x = positions[b] - ax, v1y = positions[b + 1] - ay, v1z = positions[b + 2] - az
      const v2x = nx - ax, v2y = ny - ay, v2z = nz - az
      const dot00 = v0x * v0x + v0y * v0y + v0z * v0z, dot01 = v0x * v1x + v0y * v1y + v0z * v1z
      const dot02 = v0x * v2x + v0y * v2y + v0z * v2z, dot11 = v1x * v1x + v1y * v1y + v1z * v1z
      const dot12 = v1x * v2x + v1y * v2y + v1z * v2z
      const denominator = dot00 * dot11 - dot01 * dot01
      if (denominator === 0) continue
      const inverse = 1 / denominator
      const u = (dot11 * dot02 - dot01 * dot12) * inverse, v = (dot00 * dot12 - dot01 * dot02) * inverse
      const wx = 1 - u - v, wy = v, wz = u
      let dx = px - nx, dy = py - ny, dz = pz - nz
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
      // The contact response: the largest field weight of the vertex and the face's corners blends toward the field's.
      let weight = 0
      if (field) {
        weight = Math.max(weight, field[vertex] ?? 0)
        weight = Math.max(weight, field[a / 3] ?? 0)
        weight = Math.max(weight, field[b / 3] ?? 0)
        weight = Math.max(weight, field[c / 3] ?? 0)
      }
      const spacing = baseDistance + extraDistance * weight, strength = baseStrength + extraStrength * weight
      let gap = spacing
      if (rest) {
        const rx = rest[p], ry = rest[p + 1], rz = rest[p + 2]
        closestOnFace(rest, a, b, c, rx, ry, rz)
        const ex = rx - nearX, ey = ry - nearY, ez = rz - nearZ
        gap = Math.min(gap, 0.8 * Math.sqrt(ex * ex + ey * ey + ez * ez))
      }
      if (distance >= gap) continue

      // Use the last accepted side when a small step crosses the surface.
      const qx = previous[p] - wx * previous[a] - wy * previous[b] - wz * previous[c]
      const qy = previous[p + 1] - wx * previous[a + 1] - wy * previous[b + 1] - wz * previous[c + 1]
      const qz = previous[p + 2] - wx * previous[a + 2] - wy * previous[b + 2] - wz * previous[c + 2]
      const crossed = dx * qx + dy * qy + dz * qz < 0
      if (distance < 1e-8) {
        const lengthSq = qx * qx + qy * qy + qz * qz
        if (lengthSq < 1e-16) continue
        const scale = 1 / (Math.sqrt(lengthSq) || 1)
        dx = qx * scale; dy = qy * scale; dz = qz * scale
      } else {
        const scale = (crossed ? -1 : 1) / distance
        dx *= scale; dy *= scale; dz *= scale
      }
      const push = strength * (gap + (crossed ? distance : -distance)) / (1 + (wx * wx + wy * wy + wz * wz))
      dx *= push; dy *= push; dz *= push
      positions[p] += dx; positions[a] -= dx * wx; positions[b] -= dx * wy; positions[c] -= dx * wz
      positions[p + 1] += dy; positions[a + 1] -= dy * wx; positions[b + 1] -= dy * wy; positions[c + 1] -= dy * wz
      positions[p + 2] += dz; positions[a + 2] -= dz * wx; positions[b + 2] -= dz * wy; positions[c + 2] -= dz * wz
      if (touched) touched[vertex] = touched[a / 3] = touched[b / 3] = touched[c / 3] = 1
      corrections++
    }
    // The edge search needs boxes around the corrected positions.
    if (corrections) refit()
    return corrections + repelEdges(previous, touched, active)
  }

  return Object.assign(intersects, {
    repel, crossings,
    setExempt(next: Uint8Array | null) { exempt = next; cleanBits = null },
  })
}

// For each face, the later faces (in the tree's order) that share a corner with it, in order and ended by faceCount.
// Each corner's faces are already in order, so the three lists are merged instead of gathered and sorted. Setup loops
// like this one live outside createDiskSelfContact so V8 compiles each small loop on its own while it runs.
// A face's box the old way, for a face with a NaN corner: each least and greatest taken corner by corner in index order
// with the if form (x < low), so a NaN corner is passed over, and a coordinate that is NaN at every corner gives an empty
// range (Infinity to -Infinity), never NaN.
function faceBoxSkippingNaN(pos: Float32Array, a: number, b: number, c: number, out: Float32Array, o: number) {
  for (let axis = 0; axis < 3; axis++) {
    let low = Infinity, high = -Infinity
    for (const corner of [a, b, c]) {
      const x = pos[corner + axis]
      if (x < low) low = x
      if (x > high) high = x
    }
    out[o + axis] = low
    out[o + axis + 3] = high
  }
}

function laterFaces(corners: Uint32Array, vertexFaceStart: Int32Array, vertexFaces: Int32Array, faceCount: number) {
  const laterStart = new Int32Array(faceCount + 1)
  let size = faceCount
  for (let i = 0; i < corners.length; i++) size += vertexFaceStart[corners[i] + 1] - vertexFaceStart[corners[i]]
  const later = new Int32Array(size)
  let used = 0
  for (let f = 0; f < faceCount; f++) {
    laterStart[f] = used
    const a = corners[f * 3], b = corners[f * 3 + 1], c = corners[f * 3 + 2]
    let i0 = vertexFaceStart[a], i1 = vertexFaceStart[b], i2 = vertexFaceStart[c]
    const end0 = vertexFaceStart[a + 1], end1 = vertexFaceStart[b + 1], end2 = vertexFaceStart[c + 1]
    while (i0 < end0 && vertexFaces[i0] <= f) i0++
    while (i1 < end1 && vertexFaces[i1] <= f) i1++
    while (i2 < end2 && vertexFaces[i2] <= f) i2++
    for (let last = -1; ;) {
      const x = i0 < end0 ? vertexFaces[i0] : faceCount, y = i1 < end1 ? vertexFaces[i1] : faceCount
      const z = i2 < end2 ? vertexFaces[i2] : faceCount
      let least = x < y ? x : y
      least = z < least ? z : least
      if (least === faceCount) break
      if (least !== last) later[used++] = last = least
      if (x === least) i0++
      if (y === least) i1++
      if (z === least) i2++
    }
    later[used++] = faceCount
  }
  laterStart[faceCount] = used
  return { laterStart, later }
}
