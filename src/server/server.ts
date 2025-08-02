import { ApolloServerPluginLandingPageDefaultBaseOptions } from './../../../node_modules/@apollo/server/dist/cjs/plugin/landingPage/default/types.d';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { expressMiddleware } from '@as-integrations/express4'

import http from 'http';
import { Express, NextFunction, Request, Response } from 'express';
import { CLIENT_URL, NODE_ENV, PORT, SECRET_KEY_ONE, SECRET_KEY_TWO } from './config';
import { makeExecutableSchema } from '@graphql-tools/schema';
import cors from 'cors';
import { json,urlencoded } from 'express';
import cookieSession from 'cookie-session';
import logger from './logger';




const typeDefs = `#graphql
        type User{
            username: String
        }
        type Query{
            user:User
        }
`
const resolvers = {
Query:{
    user(){
        return {username:'Danny'}
    }
}
}

export default class MonitorServer{
    private app: Express;
    private httpServer: http.Server;
    private server: ApolloServer;
    constructor(app: Express) {
        this.app = app;
        this.httpServer = http.createServer(app);
        const schema=makeExecutableSchema({typeDefs, resolvers});
        this.server = new ApolloServer({
            schema,
            plugins: [
                ApolloServerPluginDrainHttpServer({ httpServer: this.httpServer }),
                NODE_ENV === 'production'
                    ? ApolloServerPluginLandingPageDisabled()
                    : ApolloServerPluginLandingPageLocalDefault({
                        embed: true,
                    })
            ],
            
        });
    }

    async start(): Promise<void> {
        // note that you must call the start() method on the ApolloServer instance before passing the instance to expressMiddleware
        await this.server.start();
        this.standardMiddleware(this.app);
        this.startServer()
    }

    private standardMiddleware(app:Express): void {
        app.set('trust proxy', 1);
        app.use((_req:Request,res:Response,next:NextFunction) =>{
            res.header('Cache-Control', 'no-cache, no-store, must-revalidate');
            next();
        });
        app.use(
            cookieSession({
                name: 'session',
              keys:[SECRET_KEY_ONE,SECRET_KEY_TWO],
                maxAge: 24 * 7 * 3600000, 
                secure: NODE_ENV !== 'development', 
                ...(NODE_ENV !== 'development' && {
                    sameSite: 'none', 
                })
            })
        )
        this.graphqlRoute(app);
        this.healthRoute(app);
    }

    private graphqlRoute(app:Express): void {
        app.use(
            '/graphql',
            cors({
                origin: CLIENT_URL,
                credentials: true,
            }),
            json({limit:'200mb'}),
            urlencoded({extended:true, limit:'200mb'}),
            expressMiddleware(this.server,{
                context: async({req,res}:{req:Request,res:Response}) => {
                    return {
                        req,
                        res,
                };
            }
            })
        )
    }
    private healthRoute(app:Express): void {
        app.get('/health', (req: Request, res: Response) => {
            res.status(200).send('Uptimer monitor service is healthy and OK');
        });
    }

    private async startServer(): Promise<void> {
        try {
            const SERVER_PORT : number = parseInt(PORT!, 10)  || 5000;
            logger.info(`Server has startes with process id: ${process.pid}`);
            this.httpServer.listen(SERVER_PORT, () => {
                logger.info(`Server is running on port ${SERVER_PORT}`);
            });
        } catch (error) {
            logger.error('Error starting server:', error);
        }
    }
}
