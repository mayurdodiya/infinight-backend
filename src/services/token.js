const jwt = require('jsonwebtoken');
const env = require('../config/env');

const signUser = (user) => jwt.sign({ sub: String(user._id), role: 'user' }, env.jwtSecret, { expiresIn: env.userTokenExpiresIn });
const signAdmin = (admin) => jwt.sign({ sub: String(admin._id), role: 'admin' }, env.jwtSecret, { expiresIn: env.adminTokenExpiresIn });
const verify = (token) => jwt.verify(token, env.jwtSecret);

module.exports = { signUser, signAdmin, verify };
