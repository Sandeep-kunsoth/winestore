async function insertMissing(Model, key, fields) {
  const existing = await Model.findOne(key).select('_id').lean();
  if (existing) return { id: existing._id, created: false };

  try {
    const document = await Model.create({ ...fields, ...key });
    return { id: document._id, created: true };
  } catch (error) {
    if (error.code !== 11000) throw error;
    const concurrent = await Model.findOne(key).select('_id').lean();
    if (!concurrent) throw error;
    return { id: concurrent._id, created: false };
  }
}

module.exports = insertMissing;
