const { DataTypes } = require('sequelize');

const REVIEW_DECISIONS = ['approved', 'rejected'];

function defineReview(sequelize) {
  return sequelize.define('Review', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
    },
    plantRecordId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      field: 'plant_record_id',
    },
    reviewerId: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      field: 'reviewer_id',
    },
    reviewerName: {
      type: DataTypes.STRING(120),
      allowNull: false,
      defaultValue: 'Conservation Officer',
      field: 'reviewer_name',
    },
    decision: {
      type: DataTypes.ENUM(...REVIEW_DECISIONS),
      allowNull: false,
    },
    comments: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    reviewedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: 'reviewed_at',
    },
  }, {
    tableName: 'reviews',
    underscored: true,
    timestamps: true,
  });
}

module.exports = { defineReview, REVIEW_DECISIONS };