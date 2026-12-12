const express = require('express');
const prisma = require('../config/prisma');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/my', async (req, res, next) => {
  try {
    const items = await prisma.notification.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        deliveryAttempts: { orderBy: { attemptNumber: 'asc' } },
      },
    });
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
