const { DataTypes } = require('sequelize');
const { defineSpecies, CONSERVATION_STATUSES } = require('./species');
const { definePlantRecord, RECORD_STATUSES } = require('./plantRecord');
const { defineReview, REVIEW_DECISIONS } = require('./review');
const { defineTaggedPlant } = require('./taggedPlant');

const ROLE_DEFINITIONS = [
  { key: 'botanist', name: 'Botanist', description: 'Field staff who document plants.' },
  { key: 'conservation_officer', name: 'Conservation Officer', description: 'Staff who manage species and verify field data.' },
  { key: 'administrator', name: 'Administrator', description: 'Staff who manage system accounts, roles, and permissions.' },
];

function defineModels(sequelize, options = {}) {
  const Role = sequelize.define('Role', {
    id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    key: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: false },
  }, { tableName: 'roles', underscored: true });
  const User = sequelize.define('User', {
    id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    email: { type: DataTypes.STRING(254), allowNull: false, unique: true, validate: { isEmail: true } },
    displayName: { type: DataTypes.STRING(120), allowNull: false, validate: { notEmpty: true } },
    passwordHash: { type: DataTypes.STRING(255), allowNull: false, validate: { notEmpty: true } },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    tableName: 'users',
    underscored: true,
    hooks: { beforeValidate(user) { if (typeof user.email === 'string') user.email = user.email.trim().toLowerCase(); } },
  });
  const AuditLog = sequelize.define('AuditLog', {
    id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
    action: { type: DataTypes.STRING(64), allowNull: false },
    actorUserId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    targetUserId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    metadata: { type: DataTypes.JSON, allowNull: true },
  }, { tableName: 'audit_logs', underscored: true });
  const AuthToken = sequelize.define('AuthToken', {
    id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    purpose: { type: DataTypes.ENUM('refresh', 'password_reset'), allowNull: false },
    tokenHash: { type: DataTypes.CHAR(64), allowNull: false, unique: true },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    consumedAt: { type: DataTypes.DATE, allowNull: true },
  }, { tableName: 'auth_tokens', underscored: true });
  User.belongsTo(Role, { as: 'role', foreignKey: { name: 'roleId', allowNull: false } });
  Role.hasMany(User, { as: 'users', foreignKey: { name: 'roleId', allowNull: false } });
  User.hasMany(AuditLog, { as: 'auditEvents', foreignKey: { name: 'actorUserId', allowNull: true } });
  AuditLog.belongsTo(User, { as: 'actor', foreignKey: { name: 'actorUserId', allowNull: true } });
  User.hasMany(AuditLog, { as: 'targetAuditEvents', foreignKey: { name: 'targetUserId', allowNull: true } });
  AuditLog.belongsTo(User, { as: 'target', foreignKey: { name: 'targetUserId', allowNull: true } });
  User.hasMany(AuthToken, { as: 'authTokens', foreignKey: { name: 'userId', allowNull: false } });
  AuthToken.belongsTo(User, { foreignKey: { name: 'userId', allowNull: false } });

  const Device = sequelize.define('Device', {
    id: { type: DataTypes.STRING(64), primaryKey: true, allowNull: false, validate: { is: /^[A-Za-z0-9-]{1,64}$/ } },
    name: { type: DataTypes.STRING(120), allowNull: true },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, { tableName: 'devices', underscored: true });
  const TelemetryReading = sequelize.define('TelemetryReading', {
    id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
    deviceId: { type: DataTypes.STRING(64), allowNull: false },
    messageId: { type: DataTypes.UUID, allowNull: false },
    schemaVersion: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
    observedAt: { type: DataTypes.DATE(3), allowNull: true },
    receivedAt: { type: DataTypes.DATE(3), allowNull: false },
    temperatureC: { type: DataTypes.DOUBLE, allowNull: true },
    relativeHumidityPct: { type: DataTypes.DOUBLE, allowNull: true },
    sequenceNumber: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    event: { type: DataTypes.STRING(32), allowNull: true },
    uptimeSeconds: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    rssiDbm: { type: DataTypes.SMALLINT, allowNull: true },
    ldr1Raw: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    ldr2Raw: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    ldr3Raw: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    ldr1Pct: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    ldr2Pct: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    ldr3Pct: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    ldr1State: { type: DataTypes.STRING(16), allowNull: true },
    ldr2State: { type: DataTypes.STRING(16), allowNull: true },
    ldr3State: { type: DataTypes.STRING(16), allowNull: true },
    lightMaxRaw: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    imuOk: { type: DataTypes.BOOLEAN, allowNull: true },
    tiltDegrees: { type: DataTypes.DOUBLE, allowNull: true },
    joltPeakMs2: { type: DataTypes.DOUBLE, allowNull: true },
    soilRaw: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    soilPct: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    raining: { type: DataTypes.BOOLEAN, allowNull: true },
    rainRaw: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
    localAlert: { type: DataTypes.BOOLEAN, allowNull: true },
  }, {
    tableName: 'telemetry_readings', underscored: true, timestamps: false,
    indexes: [{ unique: true, name: 'telemetry_device_message_unique', fields: ['device_id', 'message_id'] }],
  });
  Device.hasMany(TelemetryReading, { foreignKey: 'deviceId', onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
  TelemetryReading.belongsTo(Device, { foreignKey: 'deviceId', onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });

  const CameraAlert = sequelize.define('CameraAlert', {
    id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
    deviceId: { type: DataTypes.STRING(64), allowNull: false },
    messageId: { type: DataTypes.UUID, allowNull: false },
    schemaVersion: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
    event: { type: DataTypes.STRING(32), allowNull: false },
    model: { type: DataTypes.STRING(64), allowNull: false },
    personCount: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
    toolCount: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
    animalCount: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
    confidence: { type: DataTypes.DOUBLE, allowNull: false },
    labels: { type: DataTypes.JSON, allowNull: false },
    nodeEvent: { type: DataTypes.STRING(32), allowNull: true },
    receivedAt: { type: DataTypes.DATE(3), allowNull: false },
  }, {
    tableName: 'camera_alerts', underscored: true, timestamps: false,
    indexes: [{ unique: true, name: 'camera_alert_device_message_unique', fields: ['device_id', 'message_id'] }],
  });
  Device.hasMany(CameraAlert, { foreignKey: 'deviceId', onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });
  CameraAlert.belongsTo(Device, { foreignKey: 'deviceId', onDelete: 'RESTRICT', onUpdate: 'RESTRICT' });

  const Species = defineSpecies(sequelize);
  const TaggedPlant = defineTaggedPlant(sequelize);
  const PlantRecord = definePlantRecord(sequelize, options);
  const Review = defineReview(sequelize);
  Species.hasMany(PlantRecord, { foreignKey: 'speciesId', as: 'plantRecords' });
  PlantRecord.belongsTo(Species, { foreignKey: 'speciesId', as: 'species' });
  Species.hasMany(TaggedPlant, { foreignKey: 'speciesId', as: 'taggedPlants' });
  TaggedPlant.belongsTo(Species, { foreignKey: 'speciesId', as: 'species' });
  TaggedPlant.hasMany(PlantRecord, { foreignKey: 'taggedPlantId', as: 'observations' });
  PlantRecord.belongsTo(TaggedPlant, { foreignKey: 'taggedPlantId', as: 'taggedPlant' });
  TaggedPlant.belongsTo(PlantRecord, { foreignKey: 'initialRecordId', as: 'initialRecord', constraints: false });
  PlantRecord.hasMany(Review, { foreignKey: 'plantRecordId', as: 'reviews' });
  Review.belongsTo(PlantRecord, { foreignKey: 'plantRecordId', as: 'plantRecord' });
  User.hasMany(PlantRecord, { foreignKey: 'submittedById', as: 'plantRecords' });
  PlantRecord.belongsTo(User, { foreignKey: 'submittedById', as: 'submitter' });
  User.hasMany(Review, { foreignKey: 'reviewerId', as: 'plantReviews' });
  Review.belongsTo(User, { foreignKey: 'reviewerId', as: 'reviewer' });
  return { Role, User, AuditLog, AuthToken, Device, TelemetryReading, CameraAlert, Species, TaggedPlant, PlantRecord, Review };
}

module.exports = {
  ROLE_DEFINITIONS, CONSERVATION_STATUSES, RECORD_STATUSES, REVIEW_DECISIONS,
  defineModels, initModels: defineModels, initializeModels: defineModels,
};
